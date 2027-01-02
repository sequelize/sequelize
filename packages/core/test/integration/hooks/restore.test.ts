import type { ModelStatic } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../support.js';

describe('Hooks#restore', () => {
  let ParanoidUser: ModelStatic;

  beforeEach(async () => {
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

  describe('on success', () => {
    it('should run hooks', async () => {
      const beforeHook = sinon.spy();
      const afterHook = sinon.spy();

      ParanoidUser.beforeRestore(beforeHook);
      ParanoidUser.afterRestore(afterHook);

      const user = await ParanoidUser.create({ username: 'Toni', mood: 'happy' });
      await user.destroy();
      await user.restore();
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).to.have.been.calledOnce;
    });
  });

  describe('on error', () => {
    it('should return an error from before', async () => {
      const beforeHook = sinon.spy();
      const afterHook = sinon.spy();

      ParanoidUser.beforeRestore(() => {
        beforeHook();
        throw new Error('Whoops!');
      });
      ParanoidUser.afterRestore(afterHook);

      const user = await ParanoidUser.create({ username: 'Toni', mood: 'happy' });
      await user.destroy();
      await expect(user.restore()).to.be.rejected;
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).not.to.have.been.called;
    });

    it('should return an error from after', async () => {
      const beforeHook = sinon.spy();
      const afterHook = sinon.spy();

      ParanoidUser.beforeRestore(beforeHook);
      ParanoidUser.afterRestore(() => {
        afterHook();
        throw new Error('Whoops!');
      });

      const user = await ParanoidUser.create({ username: 'Toni', mood: 'happy' });
      await user.destroy();
      await expect(user.restore()).to.be.rejected;
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).to.have.been.calledOnce;
    });
  });
});
