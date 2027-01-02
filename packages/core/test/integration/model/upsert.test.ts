/* eslint-disable no-await-in-loop */
import type { Model } from '@sequelize/core';
import {
  DatabaseError,
  DataTypes,
  ForeignKeyConstraintError,
  Op,
  Sequelize,
  sql,
  ValidationError,
} from '@sequelize/core';
import { expect } from 'chai';
import {
  beforeEach2,
  createSingleTestSequelizeInstance,
  getTestDialect,
  sequelize,
  useFakeTimers,
} from '../support.js';

const dialectName = getTestDialect();

describe('Model', () => {
  before(function () {
    this.clock = useFakeTimers();
  });

  after(function () {
    this.clock.restore();
  });

  beforeEach(function () {
    this.clock.reset();
  });

  beforeEach(async function () {
    this.User = this.sequelize.define('user', {
      username: DataTypes.STRING,
      foo: {
        unique: 'foobar',
        type: DataTypes.STRING,
      },
      bar: {
        unique: 'foobar',
        type: DataTypes.INTEGER,
      },
      counter: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      baz: {
        type: DataTypes.STRING,
        field: 'zab',
        defaultValue: 'BAZ_DEFAULT_VALUE',
      },
      blob: DataTypes.BLOB,
    });

    this.ModelWithFieldPK = this.sequelize.define('ModelWithFieldPK', {
      userId: {
        field: 'user_id',
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      foo: {
        type: DataTypes.STRING,
        unique: true,
      },
    });

    await this.sequelize.sync({ force: true });
  });

  if (sequelize.dialect.supports.upserts) {
    describe('upsert', () => {
      it('works with upsert on id', async function () {
        const [, created0] = await this.User.upsert({ id: 42, username: 'john' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created0).to.be.null;
        } else {
          expect(created0).to.be.true;
        }

        this.clock.tick(1000);
        const [, created] = await this.User.upsert({ id: 42, username: 'doe' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.false;
        }

        const user = await this.User.findByPk(42);
        expect(user.createdAt).to.be.ok;
        expect(user.username).to.equal('doe');
        expect(user.updatedAt).to.be.afterTime(user.createdAt);
      });

      if (dialectName === 'mariadb') {
        it('returns the auto-increment primary key on insert and duplicate key update', async function () {
          const values = { foo: 'baz', bar: 19 };
          const [inserted] = await this.User.upsert(values);
          const [unchanged] = await this.User.upsert(values);
          const [updated] = await this.User.upsert({ ...values, username: 'doe' });

          expect(inserted.id).to.be.greaterThan(0);
          expect(unchanged.id).to.equal(inserted.id);
          expect(updated.id).to.equal(inserted.id);
        });

        it('returns the mapped auto-increment key on an unchanged duplicate', async function () {
          const user = await this.ModelWithFieldPK.create({ foo: 'first' });
          const [duplicate] = await this.ModelWithFieldPK.upsert({ foo: 'first' });

          expect(duplicate.userId).to.equal(user.userId);
        });

        it('does not populate part of a composite primary key from the insert ID', async function () {
          const Item = this.sequelize.define('Item', {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            tenantId: { type: DataTypes.INTEGER, primaryKey: true },
            name: { type: DataTypes.STRING, unique: true },
          });

          await Item.sync({ force: true });
          const options = { fields: ['name'] };
          const [inserted] = await Item.upsert({ tenantId: 1, name: 'first' }, options);
          expect(inserted.tenantId).to.equal(1);
          expect(inserted.id).to.be.null;

          const first = await Item.findOne({ where: { name: 'first' } });
          await Item.create({ id: first.id, tenantId: 2, name: 'second' });
          const [matched] = await Item.upsert({ tenantId: 2, name: 'first' }, options);

          expect(matched.id).to.be.null;
          await expect(matched.destroy()).to.be.rejectedWith(
            'missing the value of its primary key "id"',
          );
          expect(await Item.count()).to.equal(2);
        });

        it('preserves a non-primary auto-increment value on an unchanged duplicate', async function () {
          const Item = this.sequelize.define('Item', {
            name: { type: DataTypes.STRING, primaryKey: true },
            sequence: { type: DataTypes.INTEGER, autoIncrement: true, unique: true },
          });

          await Item.sync({ force: true });
          const values = { name: 'first', sequence: 42 };
          await Item.create(values);
          const [duplicate] = await Item.upsert(values);

          expect(duplicate.sequence).to.equal(42);
        });

        it('preserves an explicit key when the driver returns a string zero insert ID', async () => {
          const db = createSingleTestSequelizeInstance();
          db.hooks.addListener('beforeConnect', (config: any) => {
            config.supportBigNumbers = true;
            config.bigNumberStrings = true;
          });

          const Item = db.define<any>('Item', {}, { timestamps: false });
          await Item.sync({ force: true });
          await Item.create({ id: 42 });
          const [duplicate] = await Item.upsert({ id: 42 });

          expect(duplicate.id).to.equal(42);
        });

        it('returns generated and explicit primary keys with a custom setter', async function () {
          const assignments: any[] = [];
          const Item = this.sequelize.define('Item', {
            id: {
              type: DataTypes.INTEGER,
              primaryKey: true,
              autoIncrement: true,
              set(this: Model, value: any) {
                assignments.push(value);
                this.setDataValue('id', value);
              },
            },
            name: { type: DataTypes.STRING, unique: true },
          });

          await Item.sync({ force: true });
          const [inserted] = await Item.upsert({ name: 'first' });
          const [matched] = await Item.upsert({ name: 'first' });

          expect(assignments).to.be.empty;
          expect(inserted.id).to.be.greaterThan(0);
          expect(matched.id).to.equal(inserted.id);

          await Item.create({ id: 42 });
          const [duplicate] = await Item.upsert({ id: 42 });
          const [excluded] = await Item.upsert({ id: 42 }, { fields: [] });

          expect(duplicate.id).to.equal(42);
          expect(excluded.id).to.equal(42);
        });

        it('preserves an explicit primary key on changed and unchanged duplicates', async function () {
          await this.User.create({ id: 42, username: 'john' });
          const values = { id: 42, username: 'doe' };
          const [updated] = await this.User.upsert(values);
          const [unchanged] = await this.User.upsert(values);
          const [excluded] = await this.User.upsert(values, { fields: ['username'] });

          expect(updated.id).to.equal(42);
          expect(unchanged.id).to.equal(42);
          expect(excluded.id).to.equal(42);
        });
      }

      it('works with upsert on a composite key', async function () {
        const [, created0] = await this.User.upsert({ foo: 'baz', bar: 19, username: 'john' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created0).to.be.null;
        } else {
          expect(created0).to.be.true;
        }

        this.clock.tick(1000);
        const [, created] = await this.User.upsert({ foo: 'baz', bar: 19, username: 'doe' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.false;
        }

        const user = await this.User.findOne({ where: { foo: 'baz', bar: 19 } });
        expect(user.createdAt).to.be.ok;
        expect(user.username).to.equal('doe');
        expect(user.updatedAt).to.be.afterTime(user.createdAt);
      });

      it('should work with UUIDs wth default values', async function () {
        const User = this.sequelize.define('User', {
          id: {
            primaryKey: true,
            allowNull: false,
            unique: true,
            type: DataTypes.UUID,
            defaultValue: sql.uuidV4,
          },
          name: {
            type: DataTypes.STRING,
          },
        });

        await User.sync({ force: true });
        await User.upsert({ name: 'John Doe' });
      });

      it('works with upsert on a composite primary key', async function () {
        const User = this.sequelize.define('user', {
          a: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
          b: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
          username: DataTypes.STRING,
        });

        await User.sync({ force: true });

        const [created1, created2] = await Promise.all([
          // Create two users
          User.upsert({ a: 'a', b: 'b', username: 'john' }),
          User.upsert({ a: 'a', b: 'a', username: 'curt' }),
        ]);

        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created1[1]).to.be.null;
          expect(created2[1]).to.be.null;
        } else {
          expect(created1[1]).to.be.true;
          expect(created2[1]).to.be.true;
        }

        this.clock.tick(1000);
        // Update the first one
        const [, created] = await User.upsert({ a: 'a', b: 'b', username: 'doe' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.false;
        }

        const user1 = await User.findOne({ where: { a: 'a', b: 'b' } });
        expect(user1.createdAt).to.be.ok;
        expect(user1.username).to.equal('doe');
        expect(user1.updatedAt).to.be.afterTime(user1.createdAt);

        const user2 = await User.findOne({ where: { a: 'a', b: 'a' } });
        // The second one should not be updated
        expect(user2.createdAt).to.be.ok;
        expect(user2.username).to.equal('curt');
        expect(user2.updatedAt).to.equalTime(user2.createdAt);
      });

      it('supports validations', async function () {
        const User = this.sequelize.define('user', {
          email: {
            type: DataTypes.STRING,
            validate: {
              isEmail: true,
            },
          },
        });

        await expect(User.upsert({ email: 'notanemail' })).to.eventually.be.rejectedWith(
          ValidationError,
        );
      });

      it('supports skipping validations', async function () {
        const User = this.sequelize.define('user', {
          email: {
            type: DataTypes.STRING,
            validate: {
              isEmail: true,
            },
          },
        });

        const options = { validate: false };

        await User.sync({ force: true });
        const [, created] = await User.upsert({ id: 1, email: 'notanemail' }, options);
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.true;
        }
      });

      it('works with BLOBs', async function () {
        const [, created0] = await this.User.upsert({
          id: 42,
          username: 'john',
          blob: Buffer.from('kaj'),
        });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created0).to.be.null;
        } else {
          expect(created0).to.be.ok;
        }

        this.clock.tick(1000);
        const [, created] = await this.User.upsert({
          id: 42,
          username: 'doe',
          blob: Buffer.from('andrea'),
        });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.false;
        }

        const user = await this.User.findByPk(42);
        expect(user.createdAt).to.be.ok;
        expect(user.username).to.equal('doe');
        expect(user.blob.toString()).to.equal('andrea');
        expect(user.updatedAt).to.be.afterTime(user.createdAt);
      });

      it('works with .field', async function () {
        const [, created0] = await this.User.upsert({ id: 42, baz: 'foo' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created0).to.be.null;
        } else {
          expect(created0).to.be.ok;
        }

        const [, created] = await this.User.upsert({ id: 42, baz: 'oof' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.false;
        }

        const user = await this.User.findByPk(42);
        expect(user.baz).to.equal('oof');
      });

      it('works with primary key using .field', async function () {
        const [, created0] = await this.ModelWithFieldPK.upsert({ userId: 42, foo: 'first' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created0).to.be.null;
        } else {
          expect(created0).to.be.ok;
        }

        this.clock.tick(1000);
        const [, created] = await this.ModelWithFieldPK.upsert({ userId: 42, foo: 'second' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.false;
        }

        const instance = await this.ModelWithFieldPK.findOne({ where: { userId: 42 } });
        expect(instance.foo).to.equal('second');
      });

      it('works with database functions', async function () {
        const [, created0] = await this.User.upsert({
          id: 42,
          username: 'john',
          foo: this.sequelize.fn('upper', 'mixedCase1'),
        });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created0).to.be.null;
        } else {
          expect(created0).to.be.ok;
        }

        this.clock.tick(1000);
        const [, created] = await this.User.upsert({
          id: 42,
          username: 'doe',
          foo: this.sequelize.fn('upper', 'mixedCase2'),
        });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.false;
        }

        const user = await this.User.findByPk(42);
        expect(user.createdAt).to.be.ok;
        expect(user.username).to.equal('doe');
        expect(user.foo).to.equal('MIXEDCASE2');
      });

      it('does not overwrite createdAt time on update', async function () {
        await this.User.create({ id: 42, username: 'john' });
        const user0 = await this.User.findByPk(42);
        const originalCreatedAt = user0.createdAt;
        const originalUpdatedAt = user0.updatedAt;
        this.clock.tick(5000);
        await this.User.upsert({ id: 42, username: 'doe' });
        const user = await this.User.findByPk(42);
        expect(user.updatedAt).to.be.gt(originalUpdatedAt);
        expect(user.createdAt).to.deep.equal(originalCreatedAt);
        this.clock.restore();
      });

      it('does not overwrite createdAt when supplied as an explicit insert value when using fields', async function () {
        const originalCreatedAt = new Date('2010-01-01T12:00:00.000Z');
        await this.User.upsert(
          { id: 42, username: 'john', createdAt: originalCreatedAt },
          { fields: ['id', 'username'] },
        );
        const user = await this.User.findByPk(42);
        expect(user.createdAt).to.deep.equal(originalCreatedAt);
        this.clock.restore();
      });

      it('does not overwrite createdAt on update when it is supplied as an explicit value', async function () {
        const originalCreatedAt = new Date('2010-01-01T12:00:00.000Z');
        await this.User.upsert({ id: 42, username: 'john', createdAt: originalCreatedAt });
        await this.User.upsert({
          id: 42,
          username: 'doe',
          createdAt: new Date('2020-01-01T12:00:00.000Z'),
        });

        const user = await this.User.findByPk(42);
        expect(user.username).to.equal('doe');
        expect(user.createdAt).to.deep.equal(originalCreatedAt);
      });

      it('overwrites createdAt on update when it is explicitly listed in fields', async function () {
        await this.User.upsert({
          id: 42,
          username: 'john',
          createdAt: new Date('2010-01-01T12:00:00.000Z'),
        });

        const newCreatedAt = new Date('2020-01-01T12:00:00.000Z');
        await this.User.upsert(
          { id: 42, username: 'doe', createdAt: newCreatedAt },
          { fields: ['username', 'createdAt'] },
        );

        const user = await this.User.findByPk(42);
        expect(user.username).to.equal('doe');
        expect(user.createdAt).to.deep.equal(newCreatedAt);
      });

      it('restores a soft-deleted row of a paranoid model', async function () {
        const User = this.sequelize.define(      
          'ParanoidUser',      
          { username: DataTypes.STRING },      
          { paranoid: true },      
        );      
        await User.sync({ force: true });      
      
        await User.create({ id: 42, username: 'john' });
        await User.destroy({ where: { id: 42 } });      
        expect(await User.count()).to.equal(0);      
      
        await User.upsert({ id: 42, username: 'doe' });      
      
        expect(await User.count()).to.equal(1);      
        const user = await User.findByPk(42);      
        expect(user.username).to.equal('doe');      
        expect(user.deletedAt).to.be.null;      
      });      
      
      it('does not restore a soft-deleted row when deletedAt is explicitly provided', async function () {
        const User = this.sequelize.define(      
          'ParanoidUser',      
          { username: DataTypes.STRING },      
          { paranoid: true },      
        );      
        await User.sync({ force: true });      
      
        await User.create({ id: 42, username: 'john' });
        await User.destroy({ where: { id: 42 } });      
      
        const deletedAt = new Date('2020-01-01T12:00:00.000Z');      
        await User.upsert({ id: 42, username: 'doe', deletedAt });      
      
        expect(await User.count()).to.equal(0);      
        const user = await User.findByPk(42, { paranoid: false });      
        expect(user.username).to.equal('doe');      
        expect(user.deletedAt).to.deep.equal(deletedAt);      
      });      
      
               it('falls back to a noop if no update values are found in the upsert data', async function () {
        const User = this.sequelize.define(
          'user',
          {
            username: DataTypes.STRING,
            email: {
              type: DataTypes.STRING,
              field: 'email_address',
              defaultValue: 'xxx@yyy.zzz',
            },
          },
          {
            // note, timestamps: false is important here because this test is attempting to see what happens
            // if there are NO updatable fields (including timestamp values).
            timestamps: false,
          },
        );

        await User.sync({ force: true });
        // notice how the data does not actually have the update fields.
        await User.upsert({ id: 42, username: 'jack' }, { fields: ['email'] });
        await User.upsert({ id: 42, username: 'jill' }, { fields: ['email'] });
        const user = await User.findByPk(42);
        // just making sure the user exists, i.e. the insert happened.
        expect(user).to.be.ok;
        expect(user.username).to.equal('jack'); // second upsert should not have updated username.
      });

      it('does not update using default values', async function () {
        await this.User.create({ id: 42, username: 'john', baz: 'new baz value' });
        const user0 = await this.User.findByPk(42);
        // 'username' should be 'john' since it was set
        expect(user0.username).to.equal('john');
        // 'baz' should be 'new baz value' since it was set
        expect(user0.baz).to.equal('new baz value');
        await this.User.upsert({ id: 42, username: 'doe' });
        const user = await this.User.findByPk(42);
        // 'username' was updated
        expect(user.username).to.equal('doe');
        // 'baz' should still be 'new baz value' since it was not updated
        expect(user.baz).to.equal('new baz value');
      });

      it('does not update when setting current values', async function () {
        await this.User.create({ id: 42, username: 'john' });
        const user = await this.User.findByPk(42);
        const [, created] = await this.User.upsert({ id: user.id, username: user.username });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          // After set node-mysql flags = '-FOUND_ROWS' / foundRows=false
          // result from upsert should be false when upsert a row to its current value
          // https://dev.mysql.com/doc/refman/5.7/en/insert-on-duplicate.html
          expect(created).to.equal(false);
        }
      });

      it('works when two separate uniqueKeys are passed', async function () {
        const User = this.sequelize.define('User', {
          username: {
            type: DataTypes.STRING,
            unique: true,
          },
          email: {
            type: DataTypes.STRING,
            unique: true,
          },
          city: {
            type: DataTypes.STRING,
          },
        });
        await User.sync({ force: true });
        const [, created0] = await User.upsert({
          username: 'user1',
          email: 'user1@domain.ext',
          city: 'City',
        });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created0).to.be.null;
        } else {
          expect(created0).to.be.ok;
        }

        const [, created] = await User.upsert({
          username: 'user1',
          email: 'user1@domain.ext',
          city: 'New City',
        });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.false;
        }

        const user = await User.findOne({
          where: { username: 'user1', email: 'user1@domain.ext' },
        });
        expect(user.createdAt).to.be.ok;
        expect(user.city).to.equal('New City');
      });

      it('only updates the row matching the unique key when no primary key is provided', async function () {
        const User = this.sequelize.define('User', {
          name: {
            type: DataTypes.STRING,
            unique: true,
          },
          city: DataTypes.STRING,
        });
        await User.sync({ force: true });

        await User.upsert({ name: 'january', city: 'Amsterdam' });
        await User.upsert({ name: 'july', city: 'Brussels' });
        await User.upsert({ name: 'january', city: 'Copenhagen' });

        const users = await User.findAll({ order: [['name', 'ASC']] });
        expect(users.map((user: any) => [user.name, user.city])).to.deep.equal([
          ['january', 'Copenhagen'],
          ['july', 'Brussels'],
        ]);
      });

      if (sequelize.dialect.supports.inserts.updateOnDuplicate) {
        it('keeps the auto-increment key of the existing row if the given key is null', async () => {
          const User = sequelize.define('User', {
            name: {
              type: DataTypes.STRING,
              unique: true,
            },
            city: DataTypes.STRING,
          });
          await User.sync({ force: true });
          await User.create({ id: 5, name: 'january', city: 'Amsterdam' });

          const [user] = await User.upsert({ id: null, name: 'january', city: 'Copenhagen' });

          expect(user.get('id')).to.equal(5);
          const users = await User.findAll({ attributes: ['id', 'city'], raw: true });
          expect(users).to.deep.equal([{ id: 5, city: 'Copenhagen' }]);
        });
      }

      it('matches rows by a unique key whose column name differs from its attribute name', async function () {
        const Holiday = this.sequelize.define('Holiday', {
          date: {
            type: DataTypes.DATEONLY,
            field: 'holiday_date',
            unique: true,
          },
          title: DataTypes.STRING,
        });
        await Holiday.sync({ force: true });

        await Holiday.upsert({ date: '2020-01-01', title: 'New Year' });
        await Holiday.upsert({ date: '2020-12-25', title: 'Christmas' });
        await Holiday.upsert({ date: '2020-01-01', title: "New Year's Day" });

        const holidays = await Holiday.findAll({ order: [['date', 'ASC']] });
        expect(holidays.map((holiday: any) => [holiday.date, holiday.title])).to.deep.equal([
          ['2020-01-01', "New Year's Day"],
          ['2020-12-25', 'Christmas'],
        ]);
      });

      if (sequelize.dialect.supports.dataTypes.BIGINT) {
        it('supports BIGINT attributes', async function () {
          const Counter = this.sequelize.define('Counter', {
            name: {
              type: DataTypes.STRING,
              unique: true,
            },
            total: DataTypes.BIGINT,
            previousTotal: { type: DataTypes.BIGINT, columnName: 'previous_total' },
          });
          await Counter.sync({ force: true });

          await Counter.upsert({ name: 'visits', total: 5_000_000_000 });
          await Counter.upsert({
            name: 'visits',
            total: 6_000_000_000,
            previousTotal: 5_000_000_000,
          });

          const counters = await Counter.findAll();
          expect(counters).to.have.length(1);
          expect(String(counters[0].total)).to.equal('6000000000');
          expect(String(counters[0].previousTotal)).to.equal('5000000000');
        });
      }

      it('works with returning: false', async function () {
        const User = this.sequelize.define('User', {
          name: {
            type: DataTypes.STRING,
            unique: true,
          },
          city: DataTypes.STRING,
        });
        await User.sync({ force: true });

        await User.upsert({ name: 'january', city: 'Amsterdam' }, { returning: false });
        await User.upsert({ name: 'january', city: 'Brussels' }, { returning: false });

        const users = await User.findAll();
        expect(users.map((user: any) => [user.name, user.city])).to.deep.equal([
          ['january', 'Brussels'],
        ]);
      });

      it('works when indexes are created via indexes array', async function () {
        const User = this.sequelize.define(
          'User',
          {
            username: DataTypes.STRING,
            email: DataTypes.STRING,
            city: DataTypes.STRING,
          },
          {
            indexes: [
              {
                unique: true,
                fields: ['username'],
              },
              {
                unique: true,
                fields: ['email'],
              },
            ],
          },
        );

        await User.sync({ force: true });
        const [, created0] = await User.upsert({
          username: 'user1',
          email: 'user1@domain.ext',
          city: 'City',
        });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created0).to.be.null;
        } else {
          expect(created0).to.be.ok;
        }

        const [, created] = await User.upsert({
          username: 'user1',
          email: 'user1@domain.ext',
          city: 'New City',
        });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).to.be.false;
        }

        const user = await User.findOne({
          where: { username: 'user1', email: 'user1@domain.ext' },
        });
        expect(user.createdAt).to.be.ok;
        expect(user.city).to.equal('New City');
      });

      it('works when composite indexes are created via indexes array', async () => {
        const User = sequelize.define<any>(
          'User',
          {
            name: DataTypes.STRING,
            address: DataTypes.STRING,
            city: DataTypes.STRING,
          },
          {
            indexes: [
              {
                unique: true,
                fields: ['name', 'address'],
              },
            ],
          },
        );

        await User.sync({ force: true });
        const [, created0] = await User.upsert({ name: 'user1', address: 'address', city: 'City' });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created0).to.be.null;
        } else {
          expect(created0).to.be.ok;
        }

        const [, created] = await User.upsert({
          name: 'user1',
          address: 'address',
          city: 'New City',
        });
        if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
          expect(created).to.be.null;
        } else {
          expect(created).not.to.be.ok;
        }

        const user = await User.findOne({ where: { name: 'user1', address: 'address' } });
        expect(user.createdAt).to.be.ok;
        expect(user.city).to.equal('New City');
      });

      it('works when the composite index lists its fields as objects', async () => {
        const User = sequelize.define<any>(
          'User',
          {
            name: DataTypes.STRING,
            address: DataTypes.STRING,
            city: DataTypes.STRING,
          },
          {
            indexes: [
              {
                unique: true,
                fields: [{ name: 'name' }, { name: 'address', order: 'DESC' }],
              },
            ],
          },
        );

        await User.sync({ force: true });
        await User.upsert({ name: 'user1', address: 'address', city: 'City' });
        await User.upsert({ name: 'user1', address: 'address', city: 'New City' });

        const users = await User.findAll();
        expect(users.length).to.equal(1);
        expect(users[0].city).to.equal('New City');
      });

      if (dialectName === 'mssql') {
        it('Should throw foreignKey violation for MERGE statement as ForeignKeyConstraintError', async function () {
          const User = this.sequelize.define('User', {
            username: {
              type: DataTypes.STRING,
              primaryKey: true,
            },
          });
          const Posts = this.sequelize.define('Posts', {
            title: {
              type: DataTypes.STRING,
              primaryKey: true,
            },
            username: DataTypes.STRING,
          });
          Posts.belongsTo(User, { foreignKey: 'username' });
          await this.sequelize.sync({ force: true });
          await User.create({ username: 'user1' });
          await expect(
            Posts.upsert({ title: 'Title', username: 'user2' }),
          ).to.eventually.be.rejectedWith(ForeignKeyConstraintError);
        });
      }

      if (sequelize.dialect.supports.dataTypes.DATETIME.infinity) {
        it('works when deletedAt is Infinity and part of primary key', async function () {
          const User = this.sequelize.define(
            'User',
            {
              name: {
                type: DataTypes.STRING,
                primaryKey: true,
              },
              address: DataTypes.STRING,
              deletedAt: {
                type: DataTypes.DATE,
                primaryKey: true,
                allowNull: true,
                defaultValue: Number.POSITIVE_INFINITY,
              },
            },
            {
              paranoid: true,
            },
          );

          await User.sync({ force: true });

          await Promise.all([
            User.create({ name: 'user1' }),
            User.create({ name: 'user2', deletedAt: Number.POSITIVE_INFINITY }),

            // this record is soft deleted
            User.create({ name: 'user3', deletedAt: Number.NEGATIVE_INFINITY }),
          ]);

          await User.upsert({ name: 'user1', address: 'address' });

          const users = await User.findAll({
            where: { address: null },
          });

          expect(users).to.have.lengthOf(2);
        });
      }

      if (sequelize.dialect.supports.inserts.updateOnDuplicate === ' ON DUPLICATE KEY UPDATE') {
        it('should allow to use calculated values on duplicate', async function () {
          const counter = sql`${sql.identifier('counter')} + 1`;
          await this.User.upsert({ id: 1, counter });
          await this.User.upsert({ id: 1, counter });
          const user = await this.User.findByPk(1);
          expect(user.counter).to.equal(2);
        });
      }

      if (sequelize.dialect.supports.returnValues || sequelize.dialect.supports.returnIntoValues) {
        describe('returns values', () => {
          it('works with upsert on id', async function () {
            const [user0, created0] = await this.User.upsert(
              { id: 42, username: 'john' },
              { returning: true },
            );
            expect(user0.get('id')).to.equal(42);
            expect(user0.get('username')).to.equal('john');
            if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
              expect(created0).to.be.null;
            } else {
              expect(created0).to.be.true;
            }

            const [user, created] = await this.User.upsert(
              { id: 42, username: 'doe' },
              { returning: true },
            );
            expect(user.get('id')).to.equal(42);
            expect(user.get('username')).to.equal('doe');
            if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
              expect(created).to.be.null;
            } else {
              expect(created).to.be.false;
            }
          });

          it('works for table with custom primary key field', async function () {
            const User = this.sequelize.define('User', {
              id: {
                type: DataTypes.INTEGER,
                autoIncrement: true,
                primaryKey: true,
                field: 'id_the_primary',
              },
              username: {
                type: DataTypes.STRING,
              },
            });

            await User.sync({ force: true });
            const [user0, created0] = await User.upsert(
              { id: 42, username: 'john' },
              { returning: true },
            );
            expect(user0.get('id')).to.equal(42);
            expect(user0.get('username')).to.equal('john');
            if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
              expect(created0).to.be.null;
            } else {
              expect(created0).to.be.true;
            }

            const [user, created] = await User.upsert(
              { id: 42, username: 'doe' },
              { returning: true },
            );
            expect(user.get('id')).to.equal(42);
            expect(user.get('username')).to.equal('doe');
            if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
              expect(created).to.be.null;
            } else {
              expect(created).to.be.false;
            }
          });

          it('works for non incrementing primaryKey', async function () {
            const User = this.sequelize.define('User', {
              id: {
                type: DataTypes.STRING,
                primaryKey: true,
                field: 'id_the_primary',
              },
              username: {
                type: DataTypes.STRING,
              },
            });

            await User.sync({ force: true });
            const [user0, created0] = await User.upsert(
              { id: 'surya', username: 'john' },
              { returning: true },
            );
            expect(user0.get('id')).to.equal('surya');
            expect(user0.get('username')).to.equal('john');
            if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
              expect(created0).to.be.null;
            } else {
              expect(created0).to.be.true;
            }

            const [user, created] = await User.upsert(
              { id: 'surya', username: 'doe' },
              { returning: true },
            );
            expect(user.get('id')).to.equal('surya');
            expect(user.get('username')).to.equal('doe');
            if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
              expect(created).to.be.null;
            } else {
              expect(created).to.be.false;
            }
          });

          it('returns the generated primary key when upserting on a unique key', async function () {
            const User = this.sequelize.define('User', {
              name: {
                type: DataTypes.STRING,
                unique: true,
              },
              city: DataTypes.STRING,
            });
            await User.sync({ force: true });

            await User.upsert({ name: 'january', city: 'Amsterdam' }, { returning: true });
            const [inserted] = await User.upsert(
              { name: 'july', city: 'Brussels' },
              { returning: true },
            );
            expect(inserted).to.be.instanceOf(User);
            expect(inserted.id).to.equal(2);
            expect(inserted.city).to.equal('Brussels');

            const [updated] = await User.upsert(
              { name: 'july', city: 'Copenhagen' },
              { returning: true },
            );
            expect(updated).to.be.instanceOf(User);
            expect(updated.id).to.equal(2);
            expect(updated.city).to.equal('Copenhagen');
          });

          if (dialectName !== 'mssql') {
            it('returns the generated primary key when no key identifies the row', async function () {
              const User = this.sequelize.define('User', {
                name: DataTypes.STRING,
              });
              await User.sync({ force: true });

              await User.upsert({ name: 'january' }, { returning: true });
              const [user] = await User.upsert({ name: 'july' }, { returning: true });

              expect(user).to.be.instanceOf(User);
              expect(user.id).to.equal(2);
              expect(user.name).to.equal('july');
            });
          }

          it('supports a list of columns in the "returning" option', async function () {
            const User = this.sequelize.define('User', {
              name: { type: DataTypes.STRING, unique: true },
              city: DataTypes.STRING,
            });
            await User.sync({ force: true });

            for (const city of ['Amsterdam', 'Brussels']) {
              const [user] = await User.upsert({ name: 'january', city }, { returning: ['id'] });

              expect(user.id).to.equal(1);
            }

            const users = await User.findAll();
            expect(users.map((user: any) => user.city)).to.deep.equal(['Brussels']);
          });

          it('returns the same values as a finder', async function () {
            const { dataTypes } = sequelize.dialect.supports;
            const Article = this.sequelize.define('Article', {
              slug: { type: DataTypes.STRING, unique: true },
              body: DataTypes.TEXT,
              attachment: DataTypes.BLOB,
              published: DataTypes.BOOLEAN,
              publicationDate: DataTypes.DATEONLY,
              ...(dataTypes.BIGINT && {
                views: { type: DataTypes.BIGINT, columnName: 'view_count' },
              }),
              ...(dataTypes.DECIMAL && { rating: DataTypes.DECIMAL(10, 2) }),
            });
            await Article.sync({ force: true });

            for (const [body, views] of [
              ['first', '9007199254740993'],
              ['second', '2'],
            ]) {
              const [article] = await Article.upsert({
                slug: 'a',
                body,
                attachment: Buffer.from('attachment'),
                published: true,
                publicationDate: '2020-01-01',
                ...(dataTypes.BIGINT && { views }),
                ...(dataTypes.DECIMAL && { rating: '0.5' }),
              });
              const found = await Article.findOne({ rejectOnEmpty: true });

              expect(found.body).to.equal(body);
              expect(article.get()).to.deep.include(found.get());
            }
          });

          it('should return default value set by the database (upsert)', async function () {
            const User = this.sequelize.define('User', {
              name: { type: DataTypes.STRING, primaryKey: true },
              code: { type: DataTypes.INTEGER, defaultValue: Sequelize.literal('2020') },
            });

            await User.sync({ force: true });

            const [user, created] = await User.upsert(
              { name: 'Test default value' },
              { returning: true },
            );

            expect(user.name).to.equal('Test default value');
            expect(user.code).to.equal(2020);

            if (['db2', 'sqlite3', 'postgres'].includes(dialectName)) {
              expect(created).to.be.null;
            } else {
              expect(created).to.be.true;
            }
          });
        });
      }

      if (sequelize.dialect.supports.inserts.conflictFields) {
        describe('conflictFields', () => {
          const vars = beforeEach2(async () => {
            // An Abstract joiner table. Unique constraint deliberately removed
            // to ensure that `conflictFields` is actually respected, not inferred.
            const Memberships = sequelize.define<any>('memberships', {
              user_id: DataTypes.INTEGER,
              group_id: DataTypes.INTEGER,
              permissions: DataTypes.ENUM('admin', 'member'),
            });

            await Memberships.sync({ force: true });

            await sequelize.queryInterface.addConstraint('memberships', {
              type: 'UNIQUE',
              fields: ['user_id', 'group_id'],
            });

            return { Memberships };
          });

          it('should insert with no other rows', async () => {
            const { Memberships } = vars;

            const [newRow] = await Memberships.upsert(
              {
                user_id: 1,
                group_id: 1,
                permissions: 'member',
              },
              {
                conflictFields: ['user_id', 'group_id'],
              },
            );

            expect(newRow).to.not.eq(null);
            expect(newRow.permissions).to.eq('member');
          });

          for (const returning of [true, false]) {
            it(`rejects conflictFields that match several rows (returning: ${returning})`, async () => {
              const { Memberships } = vars;
              await Memberships.bulkCreate([
                { user_id: 1, group_id: 1, permissions: 'member' },
                { user_id: 1, group_id: 2, permissions: 'member' },
              ]);

              await expect(
                Memberships.upsert(
                  { user_id: 1, permissions: 'admin' },
                  { conflictFields: ['user_id'], returning },
                ),
              ).to.be.rejectedWith(DatabaseError);

              expect(await Memberships.count({ where: { permissions: 'member' } })).to.equal(2);
            });
          }

          it('should use conflictFields as upsertKeys', async () => {
            const { Memberships } = vars;

            const [originalMembership] = await Memberships.upsert(
              {
                user_id: 1,
                group_id: 1,
                permissions: 'member',
              },
              {
                conflictFields: ['user_id', 'group_id'],
              },
            );

            expect(originalMembership).to.not.eq(null);
            expect(originalMembership.permissions).to.eq('member');

            const [updatedMembership] = await Memberships.upsert(
              {
                user_id: 1,
                group_id: 1,
                permissions: 'admin',
              },
              {
                conflictFields: ['user_id', 'group_id'],
              },
            );

            expect(updatedMembership).to.not.eq(null);
            expect(updatedMembership.permissions).to.eq('admin');
            expect(updatedMembership.id).to.eq(originalMembership.id);

            const [otherMembership] = await Memberships.upsert(
              {
                user_id: 2,
                group_id: 1,
                permissions: 'member',
              },
              {
                conflictFields: ['user_id', 'group_id'],
              },
            );

            expect(otherMembership).to.not.eq(null);
            expect(otherMembership.permissions).to.eq('member');
            expect(otherMembership.id).to.not.eq(originalMembership.id);
          });

          it('should map conflictFields to column names', async () => {
            const Employees = sequelize.define<any>('employees', {
              employeeId: {
                type: DataTypes.INTEGER,
                field: 'Employee_ID',
              },
              departmentId: {
                type: DataTypes.INTEGER,
                field: 'Department_ID',
              },
              position: DataTypes.ENUM('junior', 'senior'),
            });

            await Employees.sync({ force: true });

            await sequelize.queryInterface.addConstraint('employees', {
              type: 'UNIQUE',
              fields: ['Employee_ID', 'Department_ID'],
            });

            const [originalEmployee] = await Employees.upsert(
              {
                employeeId: 1,
                departmentId: 1,
                position: 'junior',
              },
              {
                conflictFields: ['employeeId', 'departmentId'],
              },
            );

            expect(originalEmployee).to.not.eq(null);
            expect(originalEmployee.position).to.eq('junior');

            const [updatedEmployee] = await Employees.upsert(
              {
                employeeId: 1,
                departmentId: 1,
                position: 'senior',
              },
              {
                conflictFields: ['employeeId', 'departmentId'],
              },
            );

            expect(updatedEmployee).to.not.eq(null);
            expect(updatedEmployee.position).to.eq('senior');
            expect(updatedEmployee.id).to.eq(originalEmployee.id);

            const [otherEmployee] = await Employees.upsert(
              {
                employeeId: 2,
                departmentId: 1,
                position: 'senior',
              },
              {
                conflictFields: ['employeeId', 'departmentId'],
              },
            );

            expect(otherEmployee).to.not.eq(null);
            expect(otherEmployee.position).to.eq('senior');
            expect(otherEmployee.id).to.not.eq(originalEmployee.id);
          });
        });
      }

      if (sequelize.dialect.supports.inserts.onConflictWhere) {
        describe('conflictWhere', () => {
          const vars = beforeEach2(async () => {
            const User = sequelize.define<any>(
              'users',
              {
                name: DataTypes.STRING,
                bio: DataTypes.STRING,
                isUnique: DataTypes.BOOLEAN,
              },
              {
                indexes: [
                  {
                    unique: true,
                    fields: ['name'],
                    where: { isUnique: true },
                  },
                ],
              },
            );

            await User.sync({ force: true });

            return { User };
          });

          it('should insert with no other rows', async () => {
            const { User } = vars;

            const [newRow] = await User.upsert(
              {
                name: 'John',
                isUnique: true,
              },
              {
                conflictWhere: {
                  isUnique: true,
                },
              },
            );

            expect(newRow).to.not.eq(null);
            expect(newRow.name).to.eq('John');
          });

          it('should insert without conflictWhere', async () => {
            const { User } = vars;

            await User.upsert({ name: 'John', isUnique: false });
            await User.upsert({ name: 'John', isUnique: false });

            expect(await User.count()).to.eq(2);
          });

          it('should update with another unique user', async () => {
            const { User } = vars;

            let [newRow] = await User.upsert(
              {
                name: 'John',
                isUnique: true,
                bio: 'before',
              },
              {
                conflictWhere: {
                  isUnique: true,
                },
              },
            );

            expect(newRow).to.not.eq(null);
            expect(newRow.name).to.eq('John');
            expect(newRow.bio).to.eq('before');

            [newRow] = await User.upsert(
              {
                name: 'John',
                isUnique: true,
                bio: 'after',
              },
              {
                conflictWhere: {
                  isUnique: true,
                },
              },
            );

            expect(newRow).to.not.eq(null);
            expect(newRow.name).to.eq('John');
            expect(newRow.bio).to.eq('after');

            const rowCount = await User.count();

            expect(rowCount).to.eq(1);
          });

          it('supports a conflictWhere that only contains operators', async () => {
            const { User } = vars;
            const options = { conflictWhere: { [Op.and]: [{ isUnique: true }] } };

            await User.upsert({ name: 'John', isUnique: true, bio: 'before' }, options);
            await User.upsert({ name: 'John', isUnique: true, bio: 'after' }, options);
            await User.upsert({ name: 'John', isUnique: false, bio: 'not unique' }, options);

            const users = await User.findAll({ order: ['id'] });
            expect(users.map(user => user.bio)).to.deep.eq(['after', 'not unique']);
          });

          it('allows both unique and non-unique users with the same name', async () => {
            const { User } = vars;

            let [newRow] = await User.upsert(
              {
                name: 'John',
                isUnique: true,
                bio: 'first',
              },
              {
                conflictWhere: {
                  isUnique: true,
                },
              },
            );

            expect(newRow).to.not.eq(null);
            expect(newRow.name).to.eq('John');
            expect(newRow.bio).to.eq('first');

            [newRow] = await User.upsert(
              {
                name: 'John',
                isUnique: false,
                bio: 'second',
              },
              {
                conflictWhere: {
                  isUnique: true,
                },
              },
            );

            expect(newRow).to.not.eq(null);
            expect(newRow.name).to.eq('John');
            expect(newRow.bio).to.eq('second');

            const rowCount = await User.count();

            expect(rowCount).to.eq(2);
          });

          it('allows for multiple unique users with different names', async () => {
            const { User } = vars;

            let [newRow] = await User.upsert(
              {
                name: 'John',
                isUnique: true,
                bio: 'first',
              },
              {
                conflictWhere: {
                  isUnique: true,
                },
              },
            );

            expect(newRow).to.not.eq(null);
            expect(newRow.name).to.eq('John');
            expect(newRow.bio).to.eq('first');

            [newRow] = await User.upsert(
              {
                name: 'Bob',
                isUnique: false,
                bio: 'second',
              },
              {
                conflictWhere: {
                  isUnique: true,
                },
              },
            );

            expect(newRow).to.not.eq(null);
            expect(newRow.name).to.eq('Bob');
            expect(newRow.bio).to.eq('second');

            const rowCount = await User.count();

            expect(rowCount).to.eq(2);
          });
        });
      }
    });
  }
});
