import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  ModelOptions,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes, Model, Op, UniqueConstraintError, sql } from '@sequelize/core';
import {
  Attribute,
  BelongsTo,
  BelongsToMany,
  Default,
  HasMany,
  PrimaryKey,
  Unique,
} from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import sinon from 'sinon';
import {
  beforeAll2,
  createSingleTestSequelizeInstance,
  getTestDialect,
  sequelize,
  setResetMode,
} from '../../support.js';

describe('Model.bulkCreate with ignoreDuplicates', () => {
  const { index, inserts, returnValues } = sequelize.dialect.supports;
  if (!inserts.ignoreDuplicates && !inserts.onConflictDoNothing) {
    return;
  }

  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    class Email extends Model<InferAttributes<Email>, InferCreationAttributes<Email>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      @Unique
      declare address: string;

      declare userId: number | null;
    }

    class Phone extends Model<InferAttributes<Phone>, InferCreationAttributes<Phone>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      declare number: string;

      declare userId: number | null;

      declare tagId: CreationOptional<string | null>;

      @BelongsTo(() => Tag, 'tagId')
      declare tag?: { id?: string; name: string };

      declare labelCode: CreationOptional<string | null>;

      @BelongsTo(() => Label, 'labelCode')
      declare label?: { code: string; name: string };
    }

    class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      @Unique
      declare name: string;

      @HasMany(() => Email, 'userId')
      declare emails?: Array<{ id?: number; address: string }>;

      @HasMany(() => Phone, 'userId')
      declare phones?: Array<{ id?: number; number: string }>;

      @BelongsToMany(() => Group, { through: 'UserGroup' })
      declare groups?: Array<{ id?: number; name: string }>;

      @BelongsToMany(() => Tag, { through: 'UserTag' })
      declare tags?: Array<{ id?: string; name: string }>;
    }

    class Label extends Model<InferAttributes<Label>, InferCreationAttributes<Label>> {
      @Attribute(DataTypes.STRING(20))
      @PrimaryKey
      declare code: string;

      @Attribute(DataTypes.STRING)
      @Unique
      declare name: string;
    }

    class Group extends Model<InferAttributes<Group>, InferCreationAttributes<Group>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      @Unique
      declare name: string;
    }

    class Tag extends Model<InferAttributes<Tag>, InferCreationAttributes<Tag>> {
      @Attribute(DataTypes.UUID)
      @PrimaryKey
      @Default(sql.uuidV4)
      declare id: CreationOptional<string>;

      @Attribute(DataTypes.STRING)
      @Unique
      declare name: string;
    }

    class Weight extends Model<InferAttributes<Weight>, InferCreationAttributes<Weight>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.FLOAT)
      @Unique
      declare value: number | null;

      @Attribute(DataTypes.STRING)
      @Unique
      declare name: CreationOptional<string | null>;
    }

    class Booking extends Model<InferAttributes<Booking>, InferCreationAttributes<Booking>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      @Unique
      declare code: string | null;

      @Attribute(DataTypes.STRING)
      @Unique('room_start')
      declare room: string;

      @Attribute(DataTypes.DATE)
      @Unique('room_start')
      declare start: Date;
    }

    class Reading extends Model<InferAttributes<Reading>, InferCreationAttributes<Reading>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.UUID)
      @Unique
      declare sensor: CreationOptional<string | null>;

      @Attribute(DataTypes.DATE(0))
      @Unique
      declare takenAt: CreationOptional<Date | null>;
    }

    sequelize.addModels([User, Email, Phone, Group, Tag, Weight, Booking, Reading, Label]);
    await sequelize.sync({ force: true });

    return { Booking, Email, Group, Phone, Reading, Tag, User, Weight, Label };
  });

  it('saves included instances under their own parent if the database skipped no record', async () => {
    const { Email, User } = vars;

    await User.bulkCreate(
      [
        { name: 'Alice', emails: [{ address: 'alice@example.com' }] },
        { name: 'Bob', emails: [{ address: 'bob@example.com' }] },
      ],
      { ignoreDuplicates: true, include: ['emails'] },
    );

    const alice = await User.findOne({ where: { name: 'Alice' }, rejectOnEmpty: true });
    const bob = await User.findOne({ where: { name: 'Bob' }, rejectOnEmpty: true });
    const emails = await Email.findAll({ order: ['address'] });
    expect(emails.map(email => [email.address, email.userId])).to.deep.equal([
      ['alice@example.com', alice.id],
      ['bob@example.com', bob.id],
    ]);
  });

  it('ignores the duplicates of included hasMany instances', async () => {
    const { Email, User } = vars;
    await Email.create({ address: 'old@example.com', userId: null });

    await User.bulkCreate(
      [
        {
          name: 'Alice',
          emails: [{ address: 'old@example.com' }, { address: 'alice@example.com' }],
        },
      ],
      { ignoreDuplicates: true, include: ['emails'] },
    );

    const alice = await User.findOne({ where: { name: 'Alice' }, rejectOnEmpty: true });
    const emails = await Email.findAll({ order: ['address'] });
    expect(emails.map(email => [email.address, email.userId])).to.deep.equal([
      ['alice@example.com', alice.id],
      ['old@example.com', null],
    ]);
  });

  it('ignores the duplicates of included belongsTo instances', async () => {
    const { Email, User } = vars;
    const bob = await User.create({ name: 'Bob' });

    await Email.bulkCreate(
      [{ address: 'bob@example.com', user: { id: bob.id, name: 'Bob' } } as any],
      { ignoreDuplicates: true, include: ['user'] },
    );

    const email = await Email.findOne({ rejectOnEmpty: true });
    expect(await User.count()).to.equal(1);
    expect(email.userId).to.equal(bob.id);
  });

  it('ignores the duplicates of included belongsToMany instances and of their through model', async () => {
    const { Group, User } = vars;
    const group = { id: 10, name: 'admins' };
    const user = { id: 20, name: 'Alice' };
    const options = { ignoreDuplicates: true, include: ['groups'] };

    await User.bulkCreate([{ ...user, groups: [group] }], options);
    await User.bulkCreate(
      [
        { ...user, groups: [group] },
        { id: 21, name: 'Bob', groups: [group] },
      ],
      options,
    );

    const users = await User.findAll({ include: ['groups'], order: ['id'] });
    expect(await Group.count()).to.equal(1);
    expect(users.map(({ groups, name }) => [name, groups!.map(({ id }) => id)])).to.deep.equal([
      ['Alice', [10]],
      ['Bob', [10]],
    ]);
  });

  it('does not link a skipped belongsToMany instance if its primary key is unknown', async () => {
    const { Group, User } = vars;
    await Group.create({ name: 'admins' });

    await User.bulkCreate([{ name: 'Alice', groups: [{ name: 'admins' }] }], {
      ignoreDuplicates: true,
      include: ['groups'],
    });

    const alice = await User.findOne({ include: ['groups'], rejectOnEmpty: true });
    expect(await Group.count()).to.equal(1);
    expect(alice.groups).to.deep.equal([]);
  });

  for (const [description, id] of [
    ['generated', undefined],
    ['sent', '4b2a1c1e-0f0e-4d8b-9d5c-1a2b3c4d5e02'],
  ]) {
    it(`does not link a skipped instance if no row has its ${description} primary key`, async () => {
      const { Phone, Tag, User } = vars;
      await Tag.create({ name: 'old' });
      const tag = id ? { id, name: 'old' } : { name: 'old' };

      await Phone.bulkCreate([{ number: '1', tag, userId: null }], {
        ignoreDuplicates: true,
        include: ['tag'],
      });
      await User.bulkCreate([{ name: 'Alice', tags: [tag, { name: 'new' }] }], {
        ignoreDuplicates: true,
        include: ['tags'],
      });

      const phone = await Phone.findOne({ rejectOnEmpty: true });
      const alice = await User.findOne({ include: ['tags'], rejectOnEmpty: true });
      expect(await Tag.count()).to.equal(2);
      expect(phone.tagId).to.equal(null);
      expect(alice.tags!.map(({ name }) => name)).to.deep.equal(['new']);
    });
  }

  it('does not link a skipped instance to a row whose primary key only differs in case', async () => {
    const { Label, Phone } = vars;
    await Label.create({ code: 'a', name: 'old' });

    await Phone.bulkCreate(
      ['A', 'a'].map(code => ({ number: code, label: { code, name: 'old' }, userId: null })),
      { ignoreDuplicates: true, include: ['label'] },
    );

    const isCaseSensitive = (await Label.count({ where: { code: 'A' } })) === 0;
    const phones = await Phone.findAll({ order: ['id'] });
    expect(phones.map(phone => phone.labelCode)).to.deep.equal([isCaseSensitive ? null : 'A', 'a']);
  });

  it('links a skipped instance if a row has its primary key', async () => {
    const { Phone, Tag, User } = vars;
    const { id } = await Tag.create({ name: 'old' });

    await Phone.bulkCreate([{ number: '1', tag: { id, name: 'old' }, userId: null }], {
      ignoreDuplicates: true,
      include: ['tag'],
    });
    await User.bulkCreate([{ name: 'Alice', tags: [{ id, name: 'old' }] }], {
      ignoreDuplicates: true,
      include: ['tags'],
    });

    const phone = await Phone.findOne({ rejectOnEmpty: true });
    const alice = await User.findOne({ include: ['tags'], rejectOnEmpty: true });
    expect(phone.tagId).to.equal(id);
    expect(alice.tags!.map(tag => tag.id)).to.deep.equal([id]);
  });

  it('does not ignore the duplicates of an association that disables it', async () => {
    const { Email, User } = vars;
    await Email.create({ address: 'old@example.com', userId: null });

    await expect(
      User.bulkCreate([{ name: 'Alice', emails: [{ address: 'old@example.com' }] }], {
        ignoreDuplicates: true,
        include: [{ association: 'emails', ignoreDuplicates: false }],
      }),
    ).to.be.rejectedWith(UniqueConstraintError);
  });

  it('does not keep a primary key that was not sent if the database skipped a record', async () => {
    const { User } = vars;
    const { id } = await User.create({ name: 'Bob' });

    const users = await User.bulkCreate(
      [
        { id, name: 'Alice' },
        { id, name: 'Bob' },
      ],
      { fields: ['name'], ignoreDuplicates: true, returning: ['id'] },
    );

    expect(users.map(user => user.id)).to.deep.equal([null, null]);
  });

  const { ARRAY, CITEXT, DECIMAL, JSONB } = sequelize.dialect.supports.dataTypes;
  const date = (milliseconds: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, milliseconds));
  for (const { name, type, stored, sent, isSupported } of [
    { name: 'STRING', type: DataTypes.STRING(20), stored: 'a', sent: ['b'], isSupported: true },
    {
      name: 'DATE',
      type: DataTypes.DATE(3),
      stored: date(1),
      sent: [date(1), date(2)],
      isSupported: true,
    },
    {
      name: 'DECIMAL',
      type: DataTypes.DECIMAL(10, 2),
      stored: '123.40',
      sent: ['123.4', '5'],
      isSupported: DECIMAL,
    },
    {
      name: 'CITEXT',
      type: DataTypes.CITEXT,
      stored: 'Äa',
      sent: ['ÄA', 'äa'],
      isSupported: CITEXT,
    },
    {
      name: 'JSONB',
      type: DataTypes.JSONB,
      stored: { x: 1 },
      sent: [{ x: 1 }, { x: 2 }],
      isSupported: JSONB,
    },
    {
      name: 'JSONB (number)',
      type: DataTypes.JSONB,
      stored: 1,
      sent: [1, '1'],
      isSupported: JSONB,
    },
    {
      name: 'ARRAY',
      type: ARRAY ? DataTypes.ARRAY(DataTypes.INTEGER) : DataTypes.INTEGER,
      stored: [1, 2],
      sent: [
        [1, 2],
        [2, 1],
      ],
      isSupported: ARRAY,
    },
  ]) {
    if (!isSupported) {
      continue;
    }

    it(`only links skipped instances to rows that the database finds by their ${name} key`, async () => {
      const db =
        type === DataTypes.JSONB
          ? createSingleTestSequelizeInstance({ nullJsonStringification: 'sql' })
          : sequelize;
      const Target: ModelStatic<any> = db.define(
        'Target',
        { key: { type, primaryKey: true }, name: { type: DataTypes.STRING, unique: true } },
        { rejectOnEmpty: true, timestamps: false } as ModelOptions,
      );
      const Source: ModelStatic<any> = db.define('Source', {}, { timestamps: false });
      Source.belongsTo(Target, { as: 'target', foreignKey: 'targetKey' });
      await db.sync({ force: true });
      await Target.create({ key: stored, name: 'old' });

      const select = sinon.spy(db.queryInterface, 'select');
      try {
        await Source.bulkCreate(
          sent.map(key => ({ target: { key, name: 'old' } })),
          { ignoreDuplicates: true, include: ['target'] },
        );
        expect(select.args.length).to.be.greaterThan(0);
        for (const args of select.args) {
          expect(args[2]).to.have.property('useMaster', true);
        }
      } finally {
        select.restore();
      }

      const sources = await Source.findAll({ order: ['id'] });
      const isLinked = await Promise.all(
        sent.map(async key => (await Target.count({ where: { key: { [Op.eq]: key } } })) > 0),
      );
      expect(sources.map(source => source.targetKey !== null)).to.deep.equal(isLinked);
    });
  }

  if (!returnValues) {
    it('does not set generated primary keys if the database skipped a record', async () => {
      const { User } = vars;
      await User.create({ name: 'Bob' });

      const users = await User.bulkCreate([{ name: 'Alice' }, { name: 'Bob' }, { name: 'Carol' }], {
        ignoreDuplicates: true,
      });

      expect(await User.count()).to.equal(3);
      expect(users.map(user => user.id)).to.deep.equal([null, null, null]);
    });

    it('sets generated primary keys if the database skipped no record', async () => {
      const { User } = vars;

      const users = await User.bulkCreate([{ name: 'Alice' }, { name: 'Bob' }], {
        ignoreDuplicates: true,
      });

      const alice = await User.findOne({ where: { name: 'Alice' }, rejectOnEmpty: true });
      const bob = await User.findOne({ where: { name: 'Bob' }, rejectOnEmpty: true });
      expect(users.map(user => user.id)).to.deep.equal([alice.id, bob.id]);
    });

    it('does not save included instances under a different parent if the database skipped a record', async () => {
      const { Email, User } = vars;
      await User.create({ name: 'Bob' });

      await User.bulkCreate(
        [
          { name: 'Alice', emails: [{ address: 'alice@example.com' }] },
          { name: 'Bob', emails: [{ address: 'bob@example.com' }] },
          { name: 'Carol', emails: [{ address: 'carol@example.com' }] },
        ],
        { ignoreDuplicates: true, include: ['emails'] },
      );

      const emails = await Email.findAll({ order: ['address'] });
      expect(emails.map(email => [email.address, email.userId])).to.deep.equal([
        ['alice@example.com', null],
        ['bob@example.com', null],
        ['carol@example.com', null],
      ]);
    });

    return;
  }

  it('only sets the generated primary key of the instances it inserted', async () => {
    const { User } = vars;
    await User.create({ name: 'Bob' });

    const users = await User.bulkCreate([{ name: 'Alice' }, { name: 'Bob' }, { name: 'Carol' }], {
      ignoreDuplicates: true,
    });

    const alice = await User.findOne({ where: { name: 'Alice' }, rejectOnEmpty: true });
    const carol = await User.findOne({ where: { name: 'Carol' }, rejectOnEmpty: true });
    expect(users.map(user => user.id)).to.deep.equal([alice.id, null, carol.id]);
  });

  it('sets the primary key of the first of two instances with the same unique value', async () => {
    const { User } = vars;

    const users = await User.bulkCreate([{ name: 'Alice' }, { name: 'Alice' }, { name: 'Bob' }], {
      ignoreDuplicates: true,
    });

    const alice = await User.findOne({ where: { name: 'Alice' }, rejectOnEmpty: true });
    const bob = await User.findOne({ where: { name: 'Bob' }, rejectOnEmpty: true });
    expect(users.map(user => user.id)).to.deep.equal([alice.id, null, bob.id]);
  });

  it('compares all unique values of an instance', async () => {
    const { Booking } = vars;
    const start = new Date('2026-01-01T10:00:00.000Z');
    await Booking.create({ code: 'a', room: '1', start });

    const bookings = await Booking.bulkCreate(
      [
        { code: null, room: '1', start },
        { code: null, room: '1', start: new Date(start.getTime() + 1) },
        { code: 'b', room: '2', start },
      ],
      { ignoreDuplicates: true },
    );

    const second = await Booking.findOne({ where: { code: null }, rejectOnEmpty: true });
    const third = await Booking.findOne({ where: { code: 'b' }, rejectOnEmpty: true });
    expect(bookings.map(booking => booking.id)).to.deep.equal([null, second.id, third.id]);
  });

  it('does not replace the primary key of a skipped instance', async () => {
    const { Tag } = vars;
    await Tag.create({ name: 'b' });
    const ids = [
      '4b2a1c1e-0f0e-4d8b-9d5c-1a2b3c4d5e01',
      '4b2a1c1e-0f0e-4d8b-9d5c-1a2b3c4d5e02',
      '4b2a1c1e-0f0e-4d8b-9d5c-1a2b3c4d5e03',
    ];

    const tags = await Tag.bulkCreate(
      [
        { id: ids[0], name: 'a' },
        { id: ids[1], name: 'b' },
        { id: ids[2], name: 'c' },
      ],
      { ignoreDuplicates: true, returning: ['id'] },
    );

    expect(tags.map(tag => [tag.id, tag.name])).to.deep.equal([
      [ids[0], 'a'],
      [ids[1], 'b'],
      [ids[2], 'c'],
    ]);
  });

  it('does not set the primary key if no unique value was returned', async () => {
    const { User } = vars;
    await User.create({ name: 'Bob' });

    const users = await User.bulkCreate([{ name: 'Bob' }, { name: 'Carol' }], {
      ignoreDuplicates: true,
      returning: ['id'],
    });

    expect(users.map(({ id }) => id)).to.deep.equal([null, null]);
  });

  it('only sets the primary key of the instances that have a unique value', async () => {
    const { Weight } = vars;
    await Weight.create({ name: 'a', value: null });

    const weights = await Weight.bulkCreate(
      [
        { name: 'a', value: null },
        { name: null, value: null },
        { name: 'b', value: null },
      ],
      { ignoreDuplicates: true },
    );

    const b = await Weight.findOne({ where: { name: 'b' }, rejectOnEmpty: true });
    expect(weights.map(({ id }) => id)).to.deep.equal([null, null, b.id]);
  });

  it('does not set the primary key if a unique value is an SQL expression', async () => {
    const { User } = vars;

    const users = await User.bulkCreate([{ name: sql`'Bob'` as any }, { name: 'Bob' }], {
      ignoreDuplicates: true,
    });

    expect(users.map(({ id }) => id)).to.deep.equal([null, null]);
  });

  it('does not compare a primary key that the database can generate', async () => {
    const { Weight } = vars;
    const { id } = await Weight.create({ value: 1 });

    const weights = await Weight.bulkCreate([{ value: 2 }, { id: id + 1, value: null }], {
      ignoreDuplicates: true,
    });

    expect(weights.map(weight => [weight.id, weight.value])).to.deep.equal([
      [null, 2],
      [id + 1, null],
    ]);
  });

  it('does not choose between two instances if a unique value cannot be compared', async () => {
    const { Weight } = vars;
    await Weight.create({ name: 'a', value: 1 });

    const weights = await Weight.bulkCreate(
      [
        { name: 'b', value: 1 },
        { name: 'b', value: 2 },
      ],
      { ignoreDuplicates: true },
    );

    expect(weights.map(({ id }) => id)).to.deep.equal([null, null]);
  });

  it('sets the primary key of the first of two equal instances if a unique value is null', async () => {
    const { Weight } = vars;

    const weights = await Weight.bulkCreate([{ name: 'a' }, { name: 'a', value: null }], {
      ignoreDuplicates: true,
    });

    const a = await Weight.findOne({ where: { name: 'a' }, rejectOnEmpty: true });
    expect(weights.map(({ id }) => id)).to.deep.equal([a.id, null]);
  });

  it('does not choose between two instances if a unique index is not in the model', async () => {
    const Badge = sequelize.define('Badge', {
      code: DataTypes.STRING,
      owner: { type: DataTypes.STRING, unique: true },
    });
    await Badge.sync({ force: true });
    await sequelize.queryInterface.addIndex(Badge.table, { fields: ['code'], unique: true });
    await Badge.create({ code: '1', owner: 'Alice' });

    const badges = await Badge.bulkCreate(
      [
        { code: '1', owner: 'Bob' },
        { code: '2', owner: 'Bob' },
      ],
      { ignoreDuplicates: true },
    );

    const bob = await Badge.findOne({ where: { owner: 'Bob' }, rejectOnEmpty: true });
    expect(bob.get('code')).to.equal('2');
    expect(badges.map(badge => badge.get('id'))).to.deep.equal([null, null]);
  });

  it('finds a UUID that the database returns in lowercase', async () => {
    const { Reading } = vars;
    const sensors = [
      '4B2A1C1E-0F0E-4D8B-9D5C-1A2B3C4D5E01',
      '4B2A1C1E-0F0E-4D8B-9D5C-1A2B3C4D5E02',
    ];
    await Reading.create({ sensor: sensors[0] });

    const readings = await Reading.bulkCreate(
      sensors.map(sensor => ({ sensor })),
      { ignoreDuplicates: true },
    );

    const second = await Reading.findOne({ where: { sensor: sensors[1] }, rejectOnEmpty: true });
    expect(readings.map(({ id }) => id)).to.deep.equal([null, second.id]);
  });

  if (getTestDialect() === 'sqlite3') {
    it('does not choose between two instances if the database skipped a null value', async () => {
      const Member = sequelize.define('Member', {
        name: { type: DataTypes.STRING, unique: true },
        score: { type: DataTypes.FLOAT, allowNull: false },
      });
      await Member.sync({ force: true });

      const members = await Member.bulkCreate(
        [
          { name: 'Alice', score: null },
          { name: 'Alice', score: 1 },
          { name: 'Bob', score: 2 },
        ],
        { ignoreDuplicates: true },
      );

      const bob = await Member.findOne({ where: { name: 'Bob' }, rejectOnEmpty: true });
      expect(await Member.count()).to.equal(2);
      expect(members.map(member => member.get('id'))).to.deep.equal([null, null, bob.get('id')]);
    });

    it('does not mix up UUIDs that are only different in case', async () => {
      const { Reading } = vars;
      const sensor = '4b2a1c1e-0f0e-4d8b-9d5c-1a2b3c4d5e01';
      await Reading.create({ sensor: sensor.toUpperCase() });

      const readings = await Reading.bulkCreate([{ sensor: sensor.toUpperCase() }, { sensor }], {
        ignoreDuplicates: true,
      });

      const second = await Reading.findOne({ where: { sensor }, rejectOnEmpty: true });
      expect(readings.map(({ id }) => id)).to.deep.equal([null, second.id]);
    });
  }

  if (sequelize.dialect.name === 'postgres') {
    it('does not choose between two instances if a generated primary key exists already', async () => {
      const Ticket = sequelize.define('Ticket', {
        code: { type: DataTypes.STRING, unique: true },
        seat: DataTypes.STRING,
      });
      await Ticket.sync({ force: true });
      await Ticket.create({ id: 1, code: 'a', seat: '1' });

      const tickets = await Ticket.bulkCreate(
        [
          { code: 'b', seat: '1' },
          { code: 'b', seat: '2' },
        ],
        { ignoreDuplicates: true },
      );

      const b = await Ticket.findOne({ where: { code: 'b' }, rejectOnEmpty: true });
      expect(b.get('seat')).to.equal('2');
      expect(tickets.map(ticket => ticket.get('id'))).to.deep.equal([null, null]);
    });

    it('does not compare an autoIncrement value that the database can generate', async () => {
      const Invoice = sequelize.define('Invoice', {
        id: {
          type: DataTypes.STRING,
          primaryKey: true,
          defaultValue: sql.literal('md5(random()::text)'),
        },
        note: DataTypes.STRING,
        number: { type: DataTypes.INTEGER, autoIncrement: true, unique: true },
      });
      await Invoice.sync({ force: true });

      const invoices = await Invoice.bulkCreate([{ note: 'a' }, { note: 'b', number: 1 }], {
        ignoreDuplicates: true,
      });

      const a = await Invoice.findOne({ rejectOnEmpty: true });
      expect(a.get('note')).to.equal('a');
      expect(invoices.map(invoice => invoice.get('id'))).to.not.include(a.get('id'));
    });

    it('does not compare dates that the database rounds', async () => {
      const { Reading } = vars;

      const readings = await Reading.bulkCreate(
        [
          { takenAt: new Date('2026-01-01T10:00:00.400Z') },
          { takenAt: new Date('2026-01-01T10:00:00.000Z') },
        ],
        { ignoreDuplicates: true },
      );

      expect(await Reading.count()).to.equal(1);
      expect(readings.map(({ id }) => id)).to.deep.equal([null, null]);
    });

    it('does not compare values that the database writes in a different form', async () => {
      const Device = sequelize.define('Device', {
        address: { type: DataTypes.MACADDR, unique: true },
      });
      await Device.sync({ force: true });

      const devices = await Device.bulkCreate(
        [{ address: '08-00-2b-01-02-03' }, { address: '08:00:2b:01:02:03' }],
        { ignoreDuplicates: true },
      );

      expect(await Device.count()).to.equal(1);
      expect(devices.map(device => device.get('id'))).to.deep.equal([null, null]);
    });
  }

  if (index.where) {
    it('does not use a unique index that has a where option', async () => {
      const Seat = sequelize.define(
        'Seat',
        {
          number: DataTypes.INTEGER,
          row: DataTypes.STRING,
          taken: DataTypes.BOOLEAN,
        },
        {
          indexes: [
            { fields: [{ name: 'number' }], unique: true },
            { fields: ['row'], unique: true, where: { taken: true } },
          ],
        },
      );
      await Seat.sync({ force: true });
      await Seat.create({ number: 1, row: 'a', taken: true });

      const seats = await Seat.bulkCreate(
        [
          { number: 1, row: 'a', taken: false },
          { number: 2, row: 'a', taken: false },
          { number: 3, row: 'a', taken: false },
        ],
        { ignoreDuplicates: true },
      );

      const second = await Seat.findOne({ where: { number: 2 }, rejectOnEmpty: true });
      const third = await Seat.findOne({ where: { number: 3 }, rejectOnEmpty: true });
      expect(seats.map(seat => seat.get('id'))).to.deep.equal([
        null,
        second.get('id'),
        third.get('id'),
      ]);

      const sameNumber = await Seat.bulkCreate(
        [
          { number: 4, row: 'a', taken: true },
          { number: 5, row: 'b', taken: false },
          { number: 4, row: 'c', taken: false },
        ],
        { ignoreDuplicates: true },
      );

      const fifth = await Seat.findOne({ where: { number: 5 }, rejectOnEmpty: true });
      expect(sameNumber.map(seat => seat.get('id'))).to.deep.equal([null, fifth.get('id'), null]);
    });
  }

  it('saves included instances under their own parent', async () => {
    const { Email, User } = vars;
    await User.create({ name: 'Bob' });

    await User.bulkCreate(
      [
        { name: 'Alice', emails: [{ address: 'alice@example.com' }] },
        { name: 'Bob', emails: [{ address: 'bob@example.com' }] },
        { name: 'Carol', emails: [{ address: 'carol@example.com' }] },
      ],
      { ignoreDuplicates: true, include: ['emails'] },
    );

    const alice = await User.findOne({ where: { name: 'Alice' }, rejectOnEmpty: true });
    const carol = await User.findOne({ where: { name: 'Carol' }, rejectOnEmpty: true });
    const emails = await Email.findAll({ order: ['address'] });
    expect(emails.map(email => [email.address, email.userId])).to.deep.equal([
      ['alice@example.com', alice.id],
      ['bob@example.com', null],
      ['carol@example.com', carol.id],
    ]);
  });

  it('keeps the instances of each association apart', async () => {
    const { Email, User } = vars;
    await Email.create({ address: 'old@example.com', userId: null });

    const [alice] = await User.bulkCreate(
      [
        {
          name: 'Alice',
          emails: [{ address: 'old@example.com' }, { address: 'alice@example.com' }],
          phones: [{ number: '1' }],
        },
      ],
      { include: [{ association: 'emails', ignoreDuplicates: true } as any, 'phones'] },
    );

    const email = await Email.findOne({
      where: { address: 'alice@example.com' },
      rejectOnEmpty: true,
    });
    expect(alice.emails!.map(({ id }) => id)).to.deep.equal([null, email.id]);
  });
});
