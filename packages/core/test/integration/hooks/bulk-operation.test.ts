import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../support.js';

interface CustomUserModel extends Model<
  InferAttributes<CustomUserModel>,
  InferCreationAttributes<CustomUserModel>
> {
  id: CreationOptional<number>;
  username: CreationOptional<string | null>;
  beforeHookTest: CreationOptional<boolean | null>;
  aNumber: CreationOptional<number | null>;
}

describe('Hooks', () => {
  let User: ModelStatic;
  let ParanoidUser: ModelStatic;

  beforeEach(async () => {
    User = sequelize.define('User', {
      username: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      mood: {
        type: DataTypes.ENUM(['happy', 'sad', 'neutral']),
      },
    });

    ParanoidUser = sequelize.define(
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

    await sequelize.sync({ force: true });
  });

  describe('#bulkCreate', () => {
    describe('on success', () => {
      it('should run hooks', async () => {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        User.beforeBulkCreate(beforeBulk);

        User.afterBulkCreate(afterBulk);

        await User.bulkCreate([
          { username: 'Cheech', mood: 'sad' },
          { username: 'Chong', mood: 'sad' },
        ]);

        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async () => {
        User.beforeBulkCreate(() => {
          throw new Error('Whoops!');
        });

        await expect(
          User.bulkCreate([
            { username: 'Cheech', mood: 'sad' },
            { username: 'Chong', mood: 'sad' },
          ]),
        ).to.be.rejected;
      });

      it('should return an error from after', async () => {
        User.afterBulkCreate(() => {
          throw new Error('Whoops!');
        });

        await expect(
          User.bulkCreate([
            { username: 'Cheech', mood: 'sad' },
            { username: 'Chong', mood: 'sad' },
          ]),
        ).to.be.rejected;
      });
    });

    describe('with the {individualHooks: true} option', () => {
      let CustomUser: ModelStatic<CustomUserModel>;

      beforeEach(async () => {
        CustomUser = sequelize.define<
          CustomUserModel,
          InferAttributes<CustomUserModel, { omit: 'id' }>
        >('User', {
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

        await CustomUser.sync({ force: true });
      });

      it('should run the afterCreate/beforeCreate functions for each item created successfully', async () => {
        let beforeBulkCreate = false;
        let afterBulkCreate = false;

        CustomUser.beforeBulkCreate(async () => {
          beforeBulkCreate = true;
        });

        CustomUser.afterBulkCreate(async () => {
          afterBulkCreate = true;
        });

        CustomUser.beforeCreate(async user => {
          user.beforeHookTest = true;
        });

        CustomUser.afterCreate(async user => {
          user.username = `User${user.id}`;
        });

        const records = await CustomUser.bulkCreate(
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

      it('should run the afterCreate/beforeCreate functions for each item created with an error', async () => {
        let beforeBulkCreate = false;
        let afterBulkCreate = false;

        CustomUser.beforeBulkCreate(async () => {
          beforeBulkCreate = true;
        });

        CustomUser.afterBulkCreate(async () => {
          afterBulkCreate = true;
        });

        CustomUser.beforeCreate(async () => {
          throw new Error('You shall not pass!');
        });

        CustomUser.afterCreate(async user => {
          user.username = `User${user.id}`;
        });

        await expect(
          CustomUser.bulkCreate([{ aNumber: 5 }, { aNumber: 7 }, { aNumber: 3 }], {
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
      it('should run hooks', async () => {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        User.beforeBulkUpdate(beforeBulk);
        User.afterBulkUpdate(afterBulk);

        await User.bulkCreate([
          { username: 'Cheech', mood: 'sad' },
          { username: 'Chong', mood: 'sad' },
        ]);

        await User.update({ mood: 'happy' }, { where: { mood: 'sad' } });
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async () => {
        User.beforeBulkUpdate(() => {
          throw new Error('Whoops!');
        });

        await User.bulkCreate([
          { username: 'Cheech', mood: 'sad' },
          { username: 'Chong', mood: 'sad' },
        ]);

        await expect(User.update({ mood: 'happy' }, { where: { mood: 'sad' } })).to.be.rejected;
      });

      it('should return an error from after', async () => {
        User.afterBulkUpdate(() => {
          throw new Error('Whoops!');
        });

        await User.bulkCreate([
          { username: 'Cheech', mood: 'sad' },
          { username: 'Chong', mood: 'sad' },
        ]);

        await expect(User.update({ mood: 'happy' }, { where: { mood: 'sad' } })).to.be.rejected;
      });
    });

    describe('with the {individualHooks: true} option', () => {
      let CustomUser: ModelStatic<CustomUserModel>;

      beforeEach(async () => {
        CustomUser = sequelize.define<
          CustomUserModel,
          InferAttributes<CustomUserModel, { omit: 'id' }>
        >('User', {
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

        await CustomUser.sync({ force: true });
      });

      async function updateWithHooks(): Promise<CustomUserModel[]> {
        const result: unknown[] = await CustomUser.update(
          { aNumber: 10 },
          { where: { aNumber: 1 }, individualHooks: true },
        );

        // The types only include the instances if "returning" is set
        return result[1] as CustomUserModel[];
      }

      it('should run the after/before functions for each item created successfully', async () => {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        CustomUser.beforeBulkUpdate(beforeBulk);

        CustomUser.afterBulkUpdate(afterBulk);

        CustomUser.beforeUpdate(user => {
          expect(user.changed()).to.not.be.empty;
          user.beforeHookTest = true;
        });

        CustomUser.afterUpdate((user: CustomUserModel) => {
          user.username = `User${user.id}`;
        });

        await CustomUser.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        const records = await updateWithHooks();
        expect(records).to.have.length(3);
        for (const record of records) {
          expect(record.username).to.equal(`User${record.id}`);
          expect(record.beforeHookTest).to.be.true;
        }

        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });

      it('should run the after/before functions for each item created successfully changing some data before updating', async () => {
        CustomUser.beforeUpdate(user => {
          expect(user.changed()).to.not.be.empty;
          if (user.id === 1) {
            user.aNumber! += 3;
          }
        });

        await CustomUser.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        const records = await updateWithHooks();
        expect(records).to.have.length(3);
        for (const record of records) {
          expect(record.aNumber).to.equal(10 + (record.id === 1 ? 3 : 0));
        }
      });

      it('should run the after/before functions for each item created with an error', async () => {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        CustomUser.beforeBulkUpdate(beforeBulk);

        CustomUser.afterBulkUpdate(afterBulk);

        CustomUser.beforeUpdate(() => {
          throw new Error('You shall not pass!');
        });

        CustomUser.afterUpdate(user => {
          user.username = `User${user.id}`;
        });

        await CustomUser.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }], {
          fields: ['aNumber'],
        });

        await expect(
          CustomUser.update({ aNumber: 10 }, { where: { aNumber: 1 }, individualHooks: true }),
        ).to.be.rejectedWith(Error, 'You shall not pass!');
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).not.to.have.been.called;
      });
    });
  });

  describe('#bulkDestroy', () => {
    describe('on success', () => {
      it('should run hooks', async () => {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        User.beforeBulkDestroy(beforeBulk);
        User.afterBulkDestroy(afterBulk);

        await User.destroy({ where: { username: 'Cheech', mood: 'sad' } });
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async () => {
        User.beforeBulkDestroy(() => {
          throw new Error('Whoops!');
        });

        await expect(User.destroy({ where: { username: 'Cheech', mood: 'sad' } })).to.be.rejected;
      });

      it('should return an error from after', async () => {
        User.afterBulkDestroy(() => {
          throw new Error('Whoops!');
        });

        await expect(User.destroy({ where: { username: 'Cheech', mood: 'sad' } })).to.be.rejected;
      });
    });

    describe('with the {individualHooks: true} option', () => {
      let CustomUser: ModelStatic;

      beforeEach(async () => {
        CustomUser = sequelize.define('User', {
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

        await CustomUser.sync({ force: true });
      });

      it('should run the after/before functions for each item created successfully', async () => {
        let beforeBulk = false;
        let afterBulk = false;
        let beforeHook = false;
        let afterHook = false;

        CustomUser.beforeBulkDestroy(async () => {
          beforeBulk = true;
        });

        CustomUser.afterBulkDestroy(async () => {
          afterBulk = true;
        });

        CustomUser.beforeDestroy(async () => {
          beforeHook = true;
        });

        CustomUser.afterDestroy(async () => {
          afterHook = true;
        });

        await CustomUser.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        await CustomUser.destroy({ where: { aNumber: 1 }, individualHooks: true });
        expect(beforeBulk).to.be.true;
        expect(afterBulk).to.be.true;
        expect(beforeHook).to.be.true;
        expect(afterHook).to.be.true;
      });

      it('should run the after/before functions for each item created with an error', async () => {
        let beforeBulk = false;
        let afterBulk = false;
        let beforeHook = false;
        let afterHook = false;

        CustomUser.beforeBulkDestroy(async () => {
          beforeBulk = true;
        });

        CustomUser.afterBulkDestroy(async () => {
          afterBulk = true;
        });

        CustomUser.beforeDestroy(async () => {
          beforeHook = true;
          throw new Error('You shall not pass!');
        });

        CustomUser.afterDestroy(async () => {
          afterHook = true;
        });

        await CustomUser.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }], {
          fields: ['aNumber'],
        });

        await expect(
          CustomUser.destroy({ where: { aNumber: 1 }, individualHooks: true }),
        ).to.be.rejectedWith(Error, 'You shall not pass!');
        expect(beforeBulk).to.be.true;
        expect(beforeHook).to.be.true;
        expect(afterBulk).to.be.false;
        expect(afterHook).to.be.false;
      });
    });
  });

  describe('#bulkRestore', () => {
    beforeEach(async () => {
      await ParanoidUser.bulkCreate([
        { username: 'adam', mood: 'happy' },
        { username: 'joe', mood: 'sad' },
      ]);

      await ParanoidUser.truncate();
    });

    describe('on success', () => {
      it('should run hooks', async () => {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();

        ParanoidUser.beforeBulkRestore(beforeBulk);
        ParanoidUser.afterBulkRestore(afterBulk);

        await ParanoidUser.restore({ where: { username: 'adam', mood: 'happy' } });
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async () => {
        ParanoidUser.beforeBulkRestore(() => {
          throw new Error('Whoops!');
        });

        await expect(ParanoidUser.restore({ where: { username: 'adam', mood: 'happy' } })).to.be
          .rejected;
      });

      it('should return an error from after', async () => {
        ParanoidUser.afterBulkRestore(() => {
          throw new Error('Whoops!');
        });

        await expect(ParanoidUser.restore({ where: { username: 'adam', mood: 'happy' } })).to.be
          .rejected;
      });
    });

    describe('with the {individualHooks: true} option', () => {
      let CustomParanoidUser: ModelStatic;

      beforeEach(async () => {
        CustomParanoidUser = sequelize.define(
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

        await CustomParanoidUser.sync({ force: true });
      });

      it('should run the after/before functions for each item restored successfully', async () => {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        CustomParanoidUser.beforeBulkRestore(beforeBulk);
        CustomParanoidUser.afterBulkRestore(afterBulk);
        CustomParanoidUser.beforeRestore(beforeHook);
        CustomParanoidUser.afterRestore(afterHook);

        await CustomParanoidUser.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }]);

        await CustomParanoidUser.destroy({ where: { aNumber: 1 } });
        await CustomParanoidUser.restore({ where: { aNumber: 1 }, individualHooks: true });
        expect(beforeBulk).to.have.been.calledOnce;
        expect(afterBulk).to.have.been.calledOnce;
        expect(beforeHook).to.have.been.calledThrice;
        expect(afterHook).to.have.been.calledThrice;
      });

      it('should run the after/before functions for each item restored with an error', async () => {
        const beforeBulk = sinon.spy();
        const afterBulk = sinon.spy();
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        CustomParanoidUser.beforeBulkRestore(beforeBulk);
        CustomParanoidUser.afterBulkRestore(afterBulk);
        CustomParanoidUser.beforeRestore(async () => {
          beforeHook();
          throw new Error('You shall not pass!');
        });

        CustomParanoidUser.afterRestore(afterHook);

        await CustomParanoidUser.bulkCreate([{ aNumber: 1 }, { aNumber: 1 }, { aNumber: 1 }], {
          fields: ['aNumber'],
        });
        await CustomParanoidUser.destroy({ where: { aNumber: 1 } });
        await expect(
          CustomParanoidUser.restore({ where: { aNumber: 1 }, individualHooks: true }),
        ).to.be.rejectedWith(Error, 'You shall not pass!');
        expect(beforeBulk).to.have.been.calledOnce;
        expect(beforeHook).to.have.been.calledThrice;
        expect(afterBulk).not.to.have.been.called;
        expect(afterHook).not.to.have.been.called;
      });
    });
  });
});
