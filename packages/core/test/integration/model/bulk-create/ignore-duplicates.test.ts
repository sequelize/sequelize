import type { CreationOptional, InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { DataTypes, Model, sql } from '@sequelize/core';
import { Attribute, Default, HasMany, PrimaryKey, Unique } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../../support';

describe('Model.bulkCreate with ignoreDuplicates', () => {
  const { index, inserts, returnValues } = sequelize.dialect.supports;
  if (!returnValues || !(inserts.ignoreDuplicates || inserts.onConflictDoNothing)) {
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

    sequelize.addModels([User, Email, Phone, Tag, Weight, Booking]);
    await sequelize.sync({ force: true });

    return { Booking, Email, Phone, Tag, User, Weight };
  });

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

  it('keeps the order of the rows if a unique value is an SQL expression', async () => {
    const { User } = vars;

    const users = await User.bulkCreate([{ name: sql`'Bob'` as any }, { name: 'Bob' }], {
      ignoreDuplicates: true,
    });

    const bob = await User.findOne({ where: { name: 'Bob' }, rejectOnEmpty: true });
    expect(users.map(({ id }) => id)).to.deep.equal([bob.id, null]);
  });

  it('keeps the order of the rows if the database changes a unique value', async () => {
    const { Weight } = vars;
    const { id } = await Weight.create({ value: 1 });

    const sameId = await Weight.bulkCreate([{ value: '.5' as any }, { id: id + 1, value: null }], {
      ignoreDuplicates: true,
    });
    expect(sameId[0].id).to.equal(id + 1);

    const sameValue = await Weight.bulkCreate([{ value: '.25' as any }, { value: 1 }], {
      ignoreDuplicates: true,
    });
    const quarter = await Weight.findOne({ where: { value: 0.25 }, rejectOnEmpty: true });
    expect(sameValue.map(weight => weight.id)).to.deep.equal([quarter.id, null]);
  });

  it('keeps the order of the rows if only one unique value of an instance matches', async () => {
    const { Weight } = vars;

    const weights = await Weight.bulkCreate(
      [
        { name: 'half', value: '.5' as any },
        { name: 'half', value: null },
      ],
      { ignoreDuplicates: true },
    );

    const half = await Weight.findOne({ where: { name: 'half' }, rejectOnEmpty: true });
    expect(weights.map(({ id }) => id)).to.deep.equal([half.id, null]);
  });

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
