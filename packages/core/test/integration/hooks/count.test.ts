import type { ModelStatic } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { sequelize } from '../support.js';

describe('Hooks#count', () => {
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

  beforeEach(async () => {
    await User.bulkCreate([
      { username: 'adam', mood: 'happy' },
      { username: 'joe', mood: 'sad' },
      { username: 'joe', mood: 'happy' },
    ]);
  });

  describe('on success', () => {
    it('hook runs', async () => {
      let beforeHook = false;

      User.beforeCount(() => {
        beforeHook = true;
      });

      const count = await User.count();
      expect(count).to.equal(3);
      expect(beforeHook).to.be.true;
    });

    it('beforeCount hook can change options', async () => {
      User.beforeCount(options => {
        options.where = { username: 'adam' };
      });

      await expect(User.count({ where: { username: 'joe' } })).to.eventually.equal(1);
    });
  });

  describe('on error', () => {
    it('in beforeCount hook returns error', async () => {
      User.beforeCount(() => {
        throw new Error('Oops!');
      });

      await expect(User.count({ where: { username: 'adam' } })).to.be.rejectedWith('Oops!');
    });
  });
});
