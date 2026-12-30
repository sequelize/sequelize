import { DataTypes, literal } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import * as Support from '../support.js';

describe(Support.getTestDialectTeaser('Hooks'), () => {
  beforeEach(async function () {
    this.User = this.sequelize.define('User', {
      username: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      mood: {
        type: DataTypes.ENUM(['happy', 'sad', 'neutral']),
      },
    });

    this.ParanoidUser = this.sequelize.define(
      'ParanoidUser',
      {
        username: DataTypes.STRING,
        mood: {
          type: DataTypes.ENUM(['happy', 'sad', 'neutral']),
        },
      },
      {
        paranoid: true,
      },
    );

    await this.sequelize.sync({ force: true });
  });

  describe('#bulkCreate', () => {
    describe('on success', () => {
      it('should run hooks', async function () {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        this.User.beforeBulkCreate(beforeBulk);

        this.User.afterBulkCreate(afterBulk);

        await this.User.bulkCreate([
          { username: 'Cheech', mood: 'sad' },
          { username: 'Chong', mood: 'sad' },
        ]);

        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async function () {
        this.User.beforeBulkCreate(() => {
          throw new Error('Whoops!');
        });

        await expect(
          this.User.bulkCreate([
            { username: 'Cheech', mood: 'sad' },
            { username: 'Chong', mood: 'sad' },
          ]),
        ).to.be.rejected;
      });

      it('should return an error from after', async function () {
        this.User.afterBulkCreate(() => {
          throw new Error('Whoops!');
        });

        await expect(
          this.User.bulkCreate([
            { username: 'Cheech', mood: 'sad' },
            { username: 'Chong', mood: 'sad' },
          ]),
        ).to.be.rejected;
      });
    });

    describe('with the {individualHooks: true} option', () => {
      beforeEach(async function () {
        this.User = this.sequelize.define('User', {
          username: {
            type: DataTypes.STRING,
            defaultValue: '',
          },
          beforeHookTest: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
          },
          aNumber: {
            type: DataTypes.INTEGER,
            defaultValue: 0,
          },
        });

        await this.User.sync({ force: true });
      });

      it('should run the afterCreate/beforeCreate functions for each item created successfully', async function () {
        let beforeBulkCreate = false;
        let afterBulkCreate = false;

        this.User.beforeBulkCreate(async () => {
          beforeBulkCreate = true;
        });

        this.User.afterBulkCreate(async () => {
          afterBulkCreate = true;
        });

        this.User.beforeCreate(async (user: any) => {
          user.beforeHookTest = true;
        });

        this.User.afterCreate(async (user: any) => {
          user.username = `User${user.id}`;
        });

        const records = await this.User.bulkCreate(
          [{ aNumber: 5 }, { aNumber: 7 }, { aNumber: 3 }],
          { fields: ['aNumber'], individualHooks: true },
        );
        for (const record of records) {
          expect(record.username).to.equal(`User${record.id}`);
          expect(record.beforeHookTest).to.be.true;
        }

        expect(beforeBulkCreate).to.be.true;
        expect(afterBulkCreate).to.be.true;
      });

      it('should run the afterCreate/beforeCreate functions for each item created with an error', async function () {
        let beforeBulkCreate = false;
        let afterBulkCreate = false;

        this.User.beforeBulkCreate(async () => {
          beforeBulkCreate = true;
        });

        this.User.afterBulkCreate(async () => {
          afterBulkCreate = true;
        });

        this.User.beforeCreate(async () => {
          throw new Error('You shall not pass!');
        });

        this.User.afterCreate(async (user: any) => {
          user.username = `User${user.id}`;
        });

        await expect(
          this.User.bulkCreate([{ aNumber: 5 }, { aNumber: 7 }, { aNumber: 3 }], {
            fields: ['aNumber'],
            individualHooks: true,
          }),
        ).to.be.rejectedWith(Error, 'You shall not pass!');
        expect(beforeBulkCreate).to.be.true;
        expect(afterBulkCreate).to.be.false;
      });
    });
  });

  describe('#bulkUpdate', () => {
    describe('on success', () => {
      it('should run hooks', async function () {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        this.User.beforeBulkUpdate(beforeBulk);
        this.User.afterBulkUpdate(afterBulk);

        await this.User.bulkCreate([
          { username: 'Cheech', mood: 'sad' },
          { username: 'Chong', mood: 'sad' },
        ]);

        await this.User.update({ mood: 'happy' }, { where: { mood: 'sad' } });
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async function () {
        this.User.beforeBulkUpdate(() => {
          throw new Error('Whoops!');
        });

        await this.User.bulkCreate([
          { username: 'Cheech', mood: 'sad' },
          { username: 'Chong', mood: 'sad' },
        ]);

        await expect(this.User.update({ mood: 'happy' }, { where: { mood: 'sad' } })).to.be
          .rejected;
      });

      it('should return an error from after', async function () {
        this.User.afterBulkUpdate(() => {
          throw new Error('Whoops!');
        });

        await this.User.bulkCreate([
          { username: 'Cheech', mood: 'sad' },
          { username: 'Chong', mood: 'sad' },
        ]);

        await expect(this.User.update({ mood: 'happy' }, { where: { mood: 'sad' } })).to.be
          .rejected;
      });
    });

    describe('with the {individualHooks: true} option', () => {
      beforeEach(async function () {
        this.User = this.sequelize.define('User', {
          username: {
            type: DataTypes.STRING,
            defaultValue: '',
          },
          beforeHookTest: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
          },
          aNumber: {
            type: DataTypes.INTEGER,
            defaultValue: 0,
          },
        });

        await this.User.sync({ force: true });
      });

      it('should run the after/before functions for each item created successfully', async function () {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        this.User.beforeBulkUpdate(beforeBulk);

        this.User.afterBulkUpdate(afterBulk);

        this.User.beforeUpdate((user: any) => {
          expect(user.changed()).to.not.be.empty;
          user.beforeHookTest = true;
        });

        this.User.afterUpdate((user: any) => {
          user.username = `User${user.id}`;
        });

        await this.User.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        const [, records] = await this.User.update(
          { aNumber: 10 },
          { where: { aNumber: 1 }, individualHooks: true },
        );
        expect(records).to.have.length(3);
        for (const record of records) {
          expect(record.username).to.equal(`User${record.id}`);
          expect(record.beforeHookTest).to.be.true;
        }

        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });

      it('should run the after/before functions for each item created successfully changing some data before updating', async function () {
        this.User.beforeUpdate((user: any) => {
          expect(user.changed()).to.not.be.empty;
          if (user.get('id') === 1) {
            user.set('aNumber', user.get('aNumber') + 3);
          }
        });

        await this.User.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        const [, records] = await this.User.update(
          { aNumber: 10 },
          { where: { aNumber: 1 }, individualHooks: true },
        );
        expect(records).to.have.length(3);
        for (const record of records) {
          expect(record.aNumber).to.equal(10 + (record.id === 1 ? 3 : 0));
        }
      });

      for (const changesUniformly of [true, false]) {
        it(`should only update and run the hooks of the rows selected by the limit when the hooks change the rows ${changesUniformly ? 'uniformly' : 'differently'}`, async function () {
          const updatedIds: number[] = [];
          const afterUpdate = sinon.spy();

          this.User.beforeUpdate((user: any) => {
            updatedIds.push(user.id);
            user.username = changesUniformly ? 'updated' : `User${user.id}`;
          });
          this.User.afterUpdate(afterUpdate);

          await this.User.bulkCreate([
            { username: 'initial', aNumber: 1 },
            { username: 'initial', aNumber: 1 },
            { username: 'initial', aNumber: 1 },
          ]);

          const [affectedCount] = await this.User.update(
            { aNumber: 10 },
            { where: { aNumber: 1 }, limit: 2, individualHooks: true },
          );

          expect(affectedCount).to.equal(2);
          expect(updatedIds).to.have.length(2);
          expect(afterUpdate).to.have.been.calledTwice;

          const updatedUsers = await this.User.findAll({ where: { aNumber: 10 } });
          expect(updatedUsers.map((user: any) => user.id)).to.have.members(updatedIds);
          expect(await this.User.count({ where: { aNumber: 1, username: 'initial' } })).to.equal(1);
        });
      }

      it('should not update a row selected by the limit that a hook changed so that it no longer matches', async function () {
        const user = await this.User.create({ username: 'initial', aNumber: 1 });

        this.User.beforeUpdate(async () => {
          await this.User.update({ aNumber: 2 }, { where: { id: user.id }, hooks: false });
        });

        await this.User.update(
          { username: 'updated' },
          { where: { aNumber: 1 }, limit: 1, individualHooks: true },
        );

        await user.reload();
        expect(user.aNumber).to.equal(2);
        expect(user.username).to.equal('initial');
      });

      it('should support limit with a composite primary key', async function () {
        const Item = this.sequelize.define(
          'LimitedItem',
          {
            firstKey: { type: DataTypes.INTEGER, primaryKey: true },
            secondKey: { type: DataTypes.INTEGER, primaryKey: true, columnName: 'second_key' },
            aNumber: DataTypes.INTEGER,
          },
          { timestamps: false },
        );
        await Item.sync({ force: true });
        await Item.bulkCreate([
          { firstKey: 1, secondKey: 1, aNumber: 1 },
          { firstKey: 1, secondKey: 2, aNumber: 1 },
          { firstKey: 2, secondKey: 1, aNumber: 1 },
        ]);

        const beforeUpdate = sinon.spy();
        Item.beforeUpdate(beforeUpdate);

        await Item.update(
          { aNumber: 2 },
          { where: { aNumber: 1 }, limit: 2, individualHooks: true },
        );

        expect(beforeUpdate).to.have.been.calledTwice;
        expect(await Item.count({ where: { aNumber: 2 } })).to.equal(2);
        expect(await Item.count({ where: { aNumber: 1 } })).to.equal(1);
      });

      for (const compositeKey of [true, false]) {
        for (const attributes of [['aNumber'], { exclude: ['firstKey', 'secondKey'] }]) {
          it(`should only change the rows whose hooks ran when the scope selects ${JSON.stringify(attributes)} and the primary key is ${compositeKey ? 'composite' : 'single'}`, async function () {
            const Item = this.sequelize.define(
              'ScopedItem',
              {
                firstKey: { type: DataTypes.INTEGER, primaryKey: true, columnName: 'first_key' },
                secondKey: {
                  type: DataTypes.INTEGER,
                  primaryKey: compositeKey,
                  columnName: 'second_key',
                },
                aNumber: DataTypes.INTEGER,
              },
              {
                timestamps: false,
                defaultScope: { attributes, order: [['firstKey', 'DESC']] },
              },
            );
            await Item.sync({ force: true });
            await Item.bulkCreate([
              { firstKey: 1, secondKey: 1, aNumber: 1 },
              { firstKey: 2, secondKey: 1, aNumber: 2 },
              { firstKey: 3, secondKey: 1, aNumber: 3 },
            ]);

            const updated: number[] = [];
            const destroyed: number[] = [];
            Item.beforeUpdate((item: any) => {
              updated.push(item.previous('aNumber'));
            });
            Item.beforeDestroy((item: any) => {
              destroyed.push(item.aNumber);
            });

            await Item.update({ aNumber: 10 }, { where: {}, limit: 1, individualHooks: true });

            const remaining = async () =>
              (await Item.findAll())
                .map((item: any) => item.aNumber)
                .sort((a: number, b: number) => a - b);

            expect(updated).to.have.length(1);
            expect(await remaining()).to.deep.equal([
              ...[1, 2, 3].filter(value => !updated.includes(value)),
              10,
            ]);

            const beforeDestroy = await remaining();
            await Item.destroy({ where: {}, limit: 1, individualHooks: true });

            expect(destroyed).to.have.length(1);
            expect(await remaining()).to.deep.equal(
              beforeDestroy.filter((value: number) => !destroyed.includes(value)),
            );
          });
        }

        it(`should support a high limit when the primary key is ${compositeKey ? 'composite' : 'single'}`, async function () {
          const Item = this.sequelize.define(
            'ManyItem',
            {
              firstKey: { type: DataTypes.INTEGER, primaryKey: true },
              secondKey: { type: DataTypes.INTEGER, primaryKey: compositeKey },
              aNumber: DataTypes.INTEGER,
            },
            { paranoid: true },
          );
          await Item.sync({ force: true });

          const rowCount = 2200;
          const rows = Array.from({ length: rowCount }, (_, index) => ({
            firstKey: index,
            secondKey: 1,
            aNumber: 1,
          }));
          await Promise.all(
            [0, 1, 2].map(async batch => {
              await Item.bulkCreate(rows.slice(batch * 800, (batch + 1) * 800));
            }),
          );

          const options = { where: { aNumber: 1 }, limit: rowCount - 1, individualHooks: true };

          await Item.update({ aNumber: 2 }, options);
          expect(await Item.count({ where: { aNumber: 1 } })).to.equal(1);

          await Item.destroy({ ...options, where: { aNumber: 2 } });
          expect(await Item.count()).to.equal(1);

          await Item.destroy({ ...options, where: {}, force: true });
          expect(await Item.count({ paranoid: false })).to.equal(1);
        });
      }

      it('should only apply the offset of a scope once', async function () {
        const Item = this.sequelize.define(
          'OffsetItem',
          {
            id: { type: DataTypes.INTEGER, primaryKey: true },
            aNumber: DataTypes.INTEGER,
          },
          { timestamps: false, defaultScope: { offset: 1, order: ['id'] } },
        );
        await Item.sync({ force: true });
        await Item.bulkCreate([
          { id: 1, aNumber: 1 },
          { id: 2, aNumber: 1 },
          { id: 3, aNumber: 1 },
        ]);

        const beforeDestroy = sinon.spy();
        Item.beforeDestroy(beforeDestroy);

        await Item.destroy({ where: { aNumber: 1 }, limit: 1, individualHooks: true });

        expect(beforeDestroy).to.have.been.calledOnce;
        expect(beforeDestroy.firstCall.args[0].id).to.equal(2);

        const items = await Item.withoutScope().findAll({ order: ['id'] });
        expect(items.map((item: any) => item.id)).to.deep.equal([1, 3]);
      });

      it('should not exceed the limit when a beforeFind hook removes it', async function () {
        const Item = this.sequelize.define(
          'UnlimitedItem',
          { aNumber: DataTypes.INTEGER },
          { timestamps: false },
        );
        await Item.sync({ force: true });
        await Item.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        Item.beforeFind((options: any) => {
          options.limit = null;
        });
        const beforeUpdate = sinon.spy();
        const beforeDestroy = sinon.spy();
        Item.beforeUpdate(beforeUpdate);
        Item.beforeDestroy(beforeDestroy);

        const options = { where: { aNumber: 1 }, limit: 1, individualHooks: true };

        await Item.update({ aNumber: 2 }, options);
        expect(beforeUpdate).to.have.been.calledOnce;
        expect(await Item.count({ where: { aNumber: 2 } })).to.equal(1);

        await Item.destroy(options);
        expect(beforeDestroy).to.have.been.calledOnce;
        expect(await Item.count()).to.equal(2);
      });

      it('should not exceed a literal limit when a beforeFind hook removes it', async function () {
        const Item = this.sequelize.define(
          'UnlimitedItem',
          { aNumber: DataTypes.INTEGER },
          { timestamps: false },
        );
        await Item.sync({ force: true });
        await Item.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        Item.beforeFind((options: any) => {
          options.limit = null;
        });

        await Item.destroy({ where: { aNumber: 1 }, limit: literal('1'), individualHooks: true });
        expect(await Item.count()).to.equal(2);
      });

      it('should not change rows without running their hooks when a beforeFind hook excludes them', async function () {
        const Item = this.sequelize.define(
          'SkippedItem',
          { aNumber: DataTypes.INTEGER },
          { timestamps: false },
        );
        await Item.sync({ force: true });
        await Item.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }]);

        Item.beforeFind((options: any) => {
          options.where = { aNumber: 3 };
        });

        const options = { where: { aNumber: 1 }, limit: 1, individualHooks: true };

        await Item.update({ aNumber: 2 }, options);
        await Item.destroy(options);

        expect(await Item.count({ where: { aNumber: 1 } })).to.equal(2);
      });

      it('should pass the original condition to the hooks when there is a limit', async function () {
        await this.User.create({ username: 'initial', aNumber: 1 });

        const conditions: unknown[] = [];
        const saveCondition = (_user: any, options: any) => {
          conditions.push(options.where);
        };

        this.User.beforeUpdate(saveCondition);
        this.User.beforeDestroy(saveCondition);
        this.User.afterDestroy(saveCondition);

        const where = { aNumber: 1 };
        await this.User.update({ username: 'new' }, { where, limit: 1, individualHooks: true });
        await this.User.destroy({ where, limit: 1, individualHooks: true });

        expect(conditions).to.deep.equal([where, where, where]);
      });

      it('should support limit without a primary key', async function () {
        const Log = this.sequelize.define(
          'LimitedLog',
          { aNumber: DataTypes.INTEGER },
          { timestamps: false, noPrimaryKey: true },
        );
        await Log.sync({ force: true });
        await Log.create({ aNumber: 1 });

        const beforeUpdate = sinon.spy();
        Log.beforeUpdate(beforeUpdate);

        await Log.update(
          { aNumber: 2 },
          { where: { aNumber: 1 }, limit: 1, individualHooks: true },
        );

        expect(beforeUpdate).to.have.been.calledOnce;
        expect(await Log.count({ where: { aNumber: 2 } })).to.equal(1);
      });

      it('should run the after/before functions for each item created with an error', async function () {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        this.User.beforeBulkUpdate(beforeBulk);

        this.User.afterBulkUpdate(afterBulk);

        this.User.beforeUpdate(() => {
          throw new Error('You shall not pass!');
        });

        this.User.afterUpdate((user: any) => {
          user.username = `User${user.id}`;
        });

        await this.User.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }], {
          fields: ['aNumber'],
        });

        await expect(
          this.User.update({ aNumber: 10 }, { where: { aNumber: 1 }, individualHooks: true }),
        ).to.be.rejectedWith(Error, 'You shall not pass!');
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).not.to.have.been.called;
      });
    });
  });

  describe('#bulkDestroy', () => {
    describe('on success', () => {
      it('should run hooks', async function () {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        this.User.beforeBulkDestroy(beforeBulk);
        this.User.afterBulkDestroy(afterBulk);

        await this.User.destroy({ where: { username: 'Cheech', mood: 'sad' } });
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async function () {
        this.User.beforeBulkDestroy(() => {
          throw new Error('Whoops!');
        });

        await expect(this.User.destroy({ where: { username: 'Cheech', mood: 'sad' } })).to.be
          .rejected;
      });

      it('should return an error from after', async function () {
        this.User.afterBulkDestroy(() => {
          throw new Error('Whoops!');
        });

        await expect(this.User.destroy({ where: { username: 'Cheech', mood: 'sad' } })).to.be
          .rejected;
      });
    });

    describe('with the {individualHooks: true} option', () => {
      beforeEach(async function () {
        this.User = this.sequelize.define('User', {
          username: {
            type: DataTypes.STRING,
            defaultValue: '',
          },
          beforeHookTest: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
          },
          aNumber: {
            type: DataTypes.INTEGER,
            defaultValue: 0,
          },
        });

        await this.User.sync({ force: true });
      });

      it('should run the after/before functions for each item created successfully', async function () {
        let beforeBulk = false;
        let afterBulk = false;
        let beforeHook = false;
        let afterHook = false;

        this.User.beforeBulkDestroy(async () => {
          beforeBulk = true;
        });

        this.User.afterBulkDestroy(async () => {
          afterBulk = true;
        });

        this.User.beforeDestroy(async () => {
          beforeHook = true;
        });

        this.User.afterDestroy(async () => {
          afterHook = true;
        });

        await this.User.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        await this.User.destroy({ where: { aNumber: 1 }, individualHooks: true });
        expect(beforeBulk).to.be.true;
        expect(afterBulk).to.be.true;
        expect(beforeHook).to.be.true;
        expect(afterHook).to.be.true;
      });

      for (const paranoid of [true, false]) {
        it(`should only destroy and run the hooks of the rows selected by the limit when paranoid is ${paranoid}`, async function () {
          const User = this.sequelize.define(
            'LimitedUser',
            { aNumber: DataTypes.INTEGER },
            { paranoid },
          );
          await User.sync({ force: true });

          const destroyedIds: number[] = [];
          const afterDestroy = sinon.spy();
          User.beforeDestroy((user: any) => {
            destroyedIds.push(user.id);
          });
          User.afterDestroy(afterDestroy);

          await User.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);
          const allIds = (await User.findAll()).map((user: any) => user.id);

          const destroyedCount = await User.destroy({
            where: { aNumber: 1 },
            limit: 2,
            individualHooks: true,
          });

          expect(destroyedCount).to.equal(2);
          expect(destroyedIds).to.have.length(2);
          expect(afterDestroy).to.have.been.calledTwice;

          const remainingIds = (await User.findAll()).map((user: any) => user.id);
          expect(remainingIds).to.have.members(
            allIds.filter((id: any) => !destroyedIds.includes(id)),
          );
        });
      }

      it('should not destroy a row selected by the limit that a hook changed so that it no longer matches', async function () {
        const user = await this.User.create({ username: 'initial', aNumber: 1 });

        this.User.beforeDestroy(async () => {
          await this.User.update({ aNumber: 2 }, { where: { id: user.id }, hooks: false });
        });

        await this.User.destroy({ where: { aNumber: 1 }, limit: 1, individualHooks: true });

        expect(await this.User.count({ where: { aNumber: 2 } })).to.equal(1);
      });

      it('should destroy the soft-deleted rows selected by the limit when force is true', async function () {
        const User = this.sequelize.define(
          'LimitedUser',
          { aNumber: DataTypes.INTEGER },
          { paranoid: true },
        );
        await User.sync({ force: true });
        await User.bulkCreate([{ aNumber: 1 }, { aNumber: 2 }]);
        await User.destroy({ where: { aNumber: 1 } });

        const beforeDestroy = sinon.spy();
        User.beforeDestroy(beforeDestroy);

        await User.destroy({ where: {}, limit: 2, individualHooks: true, force: true });

        expect(beforeDestroy).to.have.been.calledTwice;
        expect(await User.count({ paranoid: false })).to.equal(0);
      });

      it('should run the after/before functions for each item created with an error', async function () {
        let beforeBulk = false;
        let afterBulk = false;
        let beforeHook = false;
        let afterHook = false;

        this.User.beforeBulkDestroy(async () => {
          beforeBulk = true;
        });

        this.User.afterBulkDestroy(async () => {
          afterBulk = true;
        });

        this.User.beforeDestroy(async () => {
          beforeHook = true;
          throw new Error('You shall not pass!');
        });

        this.User.afterDestroy(async () => {
          afterHook = true;
        });

        await this.User.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }], {
          fields: ['aNumber'],
        });

        await expect(
          this.User.destroy({ where: { aNumber: 1 }, individualHooks: true }),
        ).to.be.rejectedWith(Error, 'You shall not pass!');
        expect(beforeBulk).to.be.true;
        expect(beforeHook).to.be.true;
        expect(afterBulk).to.be.false;
        expect(afterHook).to.be.false;
      });
    });
  });

  describe('#bulkRestore', () => {
    beforeEach(async function () {
      await this.ParanoidUser.bulkCreate([
        { username: 'adam', mood: 'happy' },
        { username: 'joe', mood: 'sad' },
      ]);

      await this.ParanoidUser.truncate();
    });

    describe('on success', () => {
      it('should run hooks', async function () {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        this.ParanoidUser.beforeBulkRestore(beforeBulk);
        this.ParanoidUser.afterBulkRestore(afterBulk);

        await this.ParanoidUser.restore({ where: { username: 'adam', mood: 'happy' } });
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async function () {
        this.ParanoidUser.beforeBulkRestore(() => {
          throw new Error('Whoops!');
        });

        await expect(this.ParanoidUser.restore({ where: { username: 'adam', mood: 'happy' } })).to
          .be.rejected;
      });

      it('should return an error from after', async function () {
        this.ParanoidUser.afterBulkRestore(() => {
          throw new Error('Whoops!');
        });

        await expect(this.ParanoidUser.restore({ where: { username: 'adam', mood: 'happy' } })).to
          .be.rejected;
      });
    });

    describe('with the {individualHooks: true} option', () => {
      beforeEach(async function () {
        this.ParanoidUser = this.sequelize.define(
          'ParanoidUser',
          {
            aNumber: {
              type: DataTypes.INTEGER,
              defaultValue: 0,
            },
          },
          {
            paranoid: true,
          },
        );

        await this.ParanoidUser.sync({ force: true });
      });

      it('should run the after/before functions for each item restored successfully', async function () {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        this.ParanoidUser.beforeBulkRestore(beforeBulk);
        this.ParanoidUser.afterBulkRestore(afterBulk);
        this.ParanoidUser.beforeRestore(beforeHook);
        this.ParanoidUser.afterRestore(afterHook);

        await this.ParanoidUser.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        await this.ParanoidUser.destroy({ where: { aNumber: 1 } });
        await this.ParanoidUser.restore({ where: { aNumber: 1 }, individualHooks: true });
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
        expect(beforeHook).to.have.been.calledThrice;
        expect(afterHook).to.have.been.calledThrice;
      });

      it('should run the after/before functions for each item restored with an error', async function () {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        this.ParanoidUser.beforeBulkRestore(beforeBulk);
        this.ParanoidUser.afterBulkRestore(afterBulk);
        this.ParanoidUser.beforeRestore(async () => {
          beforeHook();
          throw new Error('You shall not pass!');
        });

        this.ParanoidUser.afterRestore(afterHook);

        await this.ParanoidUser.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }], {
          fields: ['aNumber'],
        });
        await this.ParanoidUser.destroy({ where: { aNumber: 1 } });
        await expect(
          this.ParanoidUser.restore({ where: { aNumber: 1 }, individualHooks: true }),
        ).to.be.rejectedWith(Error, 'You shall not pass!');
        expect(beforeBulk).to.have.been.calledOnce;
        expect(beforeHook).to.have.been.calledThrice;
        expect(afterBulk).not.to.have.been.called;
        expect(afterHook).not.to.have.been.called;
      });
    });
  });
});
