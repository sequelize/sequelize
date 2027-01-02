import type { InferAttributes, InferCreationAttributes, Model, ModelStatic } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../support.js';

describe('Hooks#destroy', () => {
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

  describe('on success', () => {
    it('should run hooks', async () => {
      const beforeHook = sinon.spy();
      const afterHook = sinon.spy();

      User.beforeDestroy(beforeHook);
      User.afterDestroy(afterHook);

      const user = await User.create({ username: 'Toni', mood: 'happy' });
      await user.destroy();
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).to.have.been.calledOnce;
    });
  });

  describe('on error', () => {
    it('should return an error from before', async () => {
      const beforeHook = sinon.spy();
      const afterHook = sinon.spy();

      User.beforeDestroy(() => {
        beforeHook();
        throw new Error('Whoops!');
      });
      User.afterDestroy(afterHook);

      const user = await User.create({ username: 'Toni', mood: 'happy' });
      await expect(user.destroy()).to.be.rejected;
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).not.to.have.been.called;
    });

    it('should return an error from after', async () => {
      const beforeHook = sinon.spy();
      const afterHook = sinon.spy();

      User.beforeDestroy(beforeHook);
      User.afterDestroy(() => {
        afterHook();
        throw new Error('Whoops!');
      });

      const user = await User.create({ username: 'Toni', mood: 'happy' });
      await expect(user.destroy()).to.be.rejected;
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).to.have.been.calledOnce;
    });
  });

  describe('with paranoid mode enabled', () => {
    interface ParanoidUserModel extends Model<
      InferAttributes<ParanoidUserModel>,
      InferCreationAttributes<ParanoidUserModel>
    > {
      username: string | null;
      updatedBy: number | null;
      virtualField: number | null;
    }

    let ParanoidUser: ModelStatic<ParanoidUserModel>;

    beforeEach(() => {
      ParanoidUser = sequelize.define<ParanoidUserModel>(
        'ParanoidUser',
        {
          username: DataTypes.STRING,
          updatedBy: DataTypes.INTEGER,
          virtualField: {
            type: DataTypes.VIRTUAL(DataTypes.INTEGER, ['updatedBy']),
            get(this: ParanoidUserModel) {
              return this.updatedBy! - 1;
            },
          },
        },
        {
          paranoid: true,
          hooks: {
            beforeDestroy: instance => {
              instance.updatedBy = 1;
            },
          },
        },
      );
    });

    it('sets other changed values when soft deleting and a beforeDestroy hooks kicks in', async () => {
      await ParanoidUser.sync({ force: true });
      const user0 = await ParanoidUser.create({ username: 'user1' });
      await user0.destroy();
      const user = await ParanoidUser.findOne({ paranoid: false, rejectOnEmpty: true });
      expect(user.updatedBy).to.equal(1);
    });

    it('should not throw error when a beforeDestroy hook changes a virtual column', async () => {
      ParanoidUser.beforeDestroy(instance => {
        instance.virtualField = 2;
      });

      await ParanoidUser.sync({ force: true });
      const user0 = await ParanoidUser.create({ username: 'user1' });
      await user0.destroy();
      const user = await ParanoidUser.findOne({ paranoid: false, rejectOnEmpty: true });
      expect(user.virtualField).to.equal(0);
    });
  });
});
