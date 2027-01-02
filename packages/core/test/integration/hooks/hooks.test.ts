import type { InferAttributes, InferCreationAttributes, Model, ModelStatic } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { createSingleTestSequelizeInstance, sequelize } from '../support.js';

describe('Hooks', () => {
  let User: ModelStatic;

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

    await sequelize.sync({ force: true });
  });

  describe('passing DAO instances', () => {
    describe('beforeValidate / afterValidate', () => {
      it('should pass a DAO instance to the hook', async () => {
        let beforeHooked = false;
        let afterHooked = false;

        const CustomUser = sequelize.define(
          'User',
          {
            username: DataTypes.STRING,
          },
          {
            hooks: {
              async beforeValidate(user) {
                expect(user).to.be.instanceof(CustomUser);
                beforeHooked = true;
              },
              async afterValidate(user) {
                expect(user).to.be.instanceof(CustomUser);
                afterHooked = true;
              },
            },
          },
        );

        await CustomUser.sync({ force: true });
        await CustomUser.create({ username: 'bob' });
        expect(beforeHooked).to.be.true;
        expect(afterHooked).to.be.true;
      });
    });

    describe('beforeCreate / afterCreate', () => {
      it('should pass a DAO instance to the hook', async () => {
        let beforeHooked = false;
        let afterHooked = false;

        const CustomUser = sequelize.define(
          'User',
          {
            username: DataTypes.STRING,
          },
          {
            hooks: {
              async beforeCreate(user) {
                expect(user).to.be.instanceof(CustomUser);
                beforeHooked = true;
              },
              async afterCreate(user) {
                expect(user).to.be.instanceof(CustomUser);
                afterHooked = true;
              },
            },
          },
        );

        await CustomUser.sync({ force: true });
        await CustomUser.create({ username: 'bob' });
        expect(beforeHooked).to.be.true;
        expect(afterHooked).to.be.true;
      });
    });

    describe('beforeDestroy / afterDestroy', () => {
      it('should pass a DAO instance to the hook', async () => {
        let beforeHooked = false;
        let afterHooked = false;

        const CustomUser = sequelize.define(
          'User',
          {
            username: DataTypes.STRING,
          },
          {
            hooks: {
              async beforeDestroy(user) {
                expect(user).to.be.instanceof(CustomUser);
                beforeHooked = true;
              },
              async afterDestroy(user) {
                expect(user).to.be.instanceof(CustomUser);
                afterHooked = true;
              },
            },
          },
        );

        await CustomUser.sync({ force: true });
        const user = await CustomUser.create({ username: 'bob' });
        await user.destroy();
        expect(beforeHooked).to.be.true;
        expect(afterHooked).to.be.true;
      });
    });

    describe('beforeUpdate / afterUpdate', () => {
      it('should pass a DAO instance to the hook', async () => {
        let beforeHooked = false;
        let afterHooked = false;
        interface CustomUserModel extends Model<
          InferAttributes<CustomUserModel>,
          InferCreationAttributes<CustomUserModel>
        > {
          username: string | null;
        }

        const CustomUser = sequelize.define<CustomUserModel>(
          'User',
          {
            username: DataTypes.STRING,
          },
          {
            hooks: {
              async beforeUpdate(user) {
                expect(user).to.be.instanceof(CustomUser);
                beforeHooked = true;
              },
              async afterUpdate(user) {
                expect(user).to.be.instanceof(CustomUser);
                afterHooked = true;
              },
            },
          },
        );

        await CustomUser.sync({ force: true });
        const user = await CustomUser.create({ username: 'bob' });
        user.username = 'bawb';
        await user.save({ fields: ['username'] });
        expect(beforeHooked).to.be.true;
        expect(afterHooked).to.be.true;
      });
    });
  });

  describe('Model#sync', () => {
    describe('on success', () => {
      it('should run hooks', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        User.beforeSync(beforeHook);
        User.afterSync(afterHook);

        await User.sync();
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).to.have.been.calledOnce;
      });

      it('should not run hooks when "hooks = false" option passed', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        User.beforeSync(beforeHook);
        User.afterSync(afterHook);

        await User.sync({ hooks: false });
        expect(beforeHook).to.not.have.been.called;
        expect(afterHook).to.not.have.been.called;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        User.beforeSync(() => {
          beforeHook();
          throw new Error('Whoops!');
        });
        User.afterSync(afterHook);

        await expect(User.sync()).to.be.rejected;
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).not.to.have.been.called;
      });

      it('should return an error from after', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        User.beforeSync(beforeHook);
        User.afterSync(() => {
          afterHook();
          throw new Error('Whoops!');
        });

        await expect(User.sync()).to.be.rejected;
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).to.have.been.calledOnce;
      });
    });
  });

  describe('sequelize#sync', () => {
    describe('on success', () => {
      it('should run hooks', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();
        const modelBeforeHook = sinon.spy();
        const modelAfterHook = sinon.spy();

        sequelize.beforeBulkSync(beforeHook);
        User.beforeSync(modelBeforeHook);
        User.afterSync(modelAfterHook);
        sequelize.afterBulkSync(afterHook);

        await sequelize.sync();
        expect(beforeHook).to.have.been.calledOnce;
        expect(modelBeforeHook).to.have.been.calledOnce;
        expect(modelAfterHook).to.have.been.calledOnce;
        expect(afterHook).to.have.been.calledOnce;
      });

      it('should not run hooks if "hooks = false" option passed', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();
        const modelBeforeHook = sinon.spy();
        const modelAfterHook = sinon.spy();

        sequelize.beforeBulkSync(beforeHook);
        User.beforeSync(modelBeforeHook);
        User.afterSync(modelAfterHook);
        sequelize.afterBulkSync(afterHook);

        await sequelize.sync({ hooks: false });
        expect(beforeHook).to.not.have.been.called;
        expect(modelBeforeHook).to.not.have.been.called;
        expect(modelAfterHook).to.not.have.been.called;
        expect(afterHook).to.not.have.been.called;
      });

      afterEach(() => {
        sequelize.hooks.removeAllListeners();
      });
    });

    describe('on error', () => {
      it('should return an error from before', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();
        const tmpSequelize = createSingleTestSequelizeInstance();

        tmpSequelize.beforeBulkSync(() => {
          beforeHook();
          throw new Error('Whoops!');
        });

        tmpSequelize.afterBulkSync(afterHook);

        await expect(tmpSequelize.sync()).to.be.rejectedWith('Whoops!');
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).not.to.have.been.called;
      });

      it('should return an error from after', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();
        const tmpSequelize = createSingleTestSequelizeInstance();

        tmpSequelize.beforeBulkSync(beforeHook);
        tmpSequelize.afterBulkSync(() => {
          afterHook();
          throw new Error('Whoops!');
        });

        await expect(tmpSequelize.sync()).to.be.rejectedWith('Whoops!');
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).to.have.been.calledOnce;
      });

      afterEach(() => {
        sequelize.hooks.removeAllListeners();
      });
    });
  });

  describe('Sequelize hooks', () => {
    it('should run before/afterPoolAcquire hooks', async () => {
      const beforeHook = sinon.spy();
      const afterHook = sinon.spy();

      sequelize.addHook('beforePoolAcquire', beforeHook);
      sequelize.addHook('afterPoolAcquire', afterHook);

      await sequelize.authenticate();

      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).to.have.been.calledOnce;
    });
  });
});
