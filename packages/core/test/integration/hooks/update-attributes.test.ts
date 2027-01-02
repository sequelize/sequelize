import type { InferAttributes, InferCreationAttributes, Model, ModelStatic } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../support.js';

describe('Hooks#update', () => {
  interface UserModel extends Model<
    InferAttributes<UserModel>,
    InferCreationAttributes<UserModel>
  > {
    username: string;
    mood: 'happy' | 'sad' | 'neutral' | null;
  }

  let User: ModelStatic<UserModel>;

  beforeEach(async () => {
    User = sequelize.define<UserModel>('User', {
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
      const beforeSave = sinon.spy();
      const afterSave = sinon.spy();

      User.beforeUpdate(beforeHook);
      User.afterUpdate(afterHook);
      User.beforeSave(beforeSave);
      User.afterSave(afterSave);

      const user = await User.create({ username: 'Toni', mood: 'happy' });
      const user0 = await user.update({ username: 'Chong' });
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).to.have.been.calledOnce;
      expect(beforeSave).to.have.been.calledTwice;
      expect(afterSave).to.have.been.calledTwice;
      expect(user0.username).to.equal('Chong');
    });
  });

  describe('on error', () => {
    it('should return an error from before', async () => {
      const beforeHook = sinon.spy();
      const afterHook = sinon.spy();
      const beforeSave = sinon.spy();
      const afterSave = sinon.spy();

      User.beforeUpdate(() => {
        beforeHook();
        throw new Error('Whoops!');
      });
      User.afterUpdate(afterHook);
      User.beforeSave(beforeSave);
      User.afterSave(afterSave);

      const user = await User.create({ username: 'Toni', mood: 'happy' });
      await expect(user.update({ username: 'Chong' })).to.be.rejected;
      expect(beforeHook).to.have.been.calledOnce;
      expect(beforeSave).to.have.been.calledOnce;
      expect(afterHook).not.to.have.been.called;
      expect(afterSave).to.have.been.calledOnce;
    });

    it('should return an error from after', async () => {
      const beforeHook = sinon.spy();
      const afterHook = sinon.spy();
      const beforeSave = sinon.spy();
      const afterSave = sinon.spy();

      User.beforeUpdate(beforeHook);
      User.afterUpdate(() => {
        afterHook();
        throw new Error('Whoops!');
      });
      User.beforeSave(beforeSave);
      User.afterSave(afterSave);

      const user = await User.create({ username: 'Toni', mood: 'happy' });
      await expect(user.update({ username: 'Chong' })).to.be.rejected;
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).to.have.been.calledOnce;
      expect(beforeSave).to.have.been.calledTwice;
      expect(afterSave).to.have.been.calledOnce;
    });
  });

  describe('preserves changes to instance', () => {
    it('beforeValidate', async () => {
      User.beforeValidate(user => {
        user.mood = 'happy';
      });

      // @ts-expect-error -- the hook replaces the invalid value
      const user0 = await User.create({ username: 'fireninja', mood: 'invalid' });
      const user = await user0.update({ username: 'hero' });
      expect(user.username).to.equal('hero');
      expect(user.mood).to.equal('happy');
    });

    it('afterValidate', async () => {
      User.afterValidate(user => {
        user.mood = 'sad';
      });

      const user0 = await User.create({ username: 'fireninja', mood: 'neutral' });
      const user = await user0.update({ username: 'spider' });
      expect(user.username).to.equal('spider');
      expect(user.mood).to.equal('sad');
    });

    it('beforeSave', async () => {
      let hookCalled = 0;

      User.beforeSave(user => {
        user.mood = 'happy';
        hookCalled++;
      });

      const user0 = await User.create({ username: 'fireninja', mood: 'neutral' });
      const user = await user0.update({ username: 'spider', mood: 'sad' });
      expect(user.username).to.equal('spider');
      expect(user.mood).to.equal('happy');
      expect(hookCalled).to.equal(2);
    });

    it('beforeSave with beforeUpdate', async () => {
      let hookCalled = 0;

      User.beforeUpdate(user => {
        user.mood = 'sad';
        hookCalled++;
      });

      User.beforeSave(user => {
        user.mood = 'happy';
        hookCalled++;
      });

      const user0 = await User.create({ username: 'akira' });
      const user = await user0.update({ username: 'spider', mood: 'sad' });
      expect(user.mood).to.equal('happy');
      expect(user.username).to.equal('spider');
      expect(hookCalled).to.equal(3);
    });
  });
});
