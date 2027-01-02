import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { sequelize } from '../support.js';

describe('Hooks#find', () => {
  interface UserModel extends Model<
    InferAttributes<UserModel>,
    InferCreationAttributes<UserModel>
  > {
    id: CreationOptional<number>;
    username: string;
    mood: 'happy' | 'sad' | 'neutral' | null;
  }

  let User: ModelStatic<UserModel>;

  beforeEach(async () => {
    User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' }>>('User', {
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
    ]);
  });

  it('allow changing attributes via beforeFind #5675', async () => {
    User.beforeFind(options => {
      options.attributes = {
        include: [['id', 'my_id']],
      };
    });
    const users = await User.findAll({});
    expect(users).to.have.length(2);
    expect(users[0].get('my_id')).to.equal(users[0].id);
  });

  describe('on success', () => {
    it('all hooks run', async () => {
      let beforeHook = false;
      let beforeHook2 = false;
      let beforeHook3 = false;
      let afterHook = false;

      User.beforeFind(() => {
        beforeHook = true;
      });

      User.beforeFindAfterExpandIncludeAll(() => {
        beforeHook2 = true;
      });

      User.beforeFindAfterOptions(() => {
        beforeHook3 = true;
      });

      User.afterFind(() => {
        afterHook = true;
      });

      const user = await User.findOne({ where: { username: 'adam' }, rejectOnEmpty: true });
      expect(user.mood).to.equal('happy');
      expect(beforeHook).to.be.true;
      expect(beforeHook2).to.be.true;
      expect(beforeHook3).to.be.true;
      expect(afterHook).to.be.true;
    });

    it('beforeFind hook can change options', async () => {
      User.beforeFind(options => {
        options.where = { username: 'joe' };
      });

      const user = await User.findOne({ where: { username: 'adam' }, rejectOnEmpty: true });
      expect(user.mood).to.equal('sad');
    });

    it('beforeFindAfterExpandIncludeAll hook can change options', async () => {
      User.beforeFindAfterExpandIncludeAll(options => {
        options.where = { username: 'joe' };
      });

      const user = await User.findOne({ where: { username: 'adam' }, rejectOnEmpty: true });
      expect(user.mood).to.equal('sad');
    });

    it('beforeFindAfterOptions hook can change options', async () => {
      User.beforeFindAfterOptions(options => {
        options.where = { username: 'joe' };
      });

      const user = await User.findOne({ where: { username: 'adam' }, rejectOnEmpty: true });
      expect(user.mood).to.equal('sad');
    });

    it('afterFind hook can change results', async () => {
      User.afterFind((user: UserModel) => {
        user.mood = 'sad';
      });

      const user = await User.findOne({ where: { username: 'adam' }, rejectOnEmpty: true });
      expect(user.mood).to.equal('sad');
    });
  });

  describe('on error', () => {
    it('in beforeFind hook returns error', async () => {
      User.beforeFind(() => {
        throw new Error('Oops!');
      });

      await expect(User.findOne({ where: { username: 'adam' } })).to.be.rejectedWith(
        Error,
        'Oops!',
      );
    });

    it('in beforeFindAfterExpandIncludeAll hook returns error', async () => {
      User.beforeFindAfterExpandIncludeAll(() => {
        throw new Error('Oops!');
      });

      await expect(User.findOne({ where: { username: 'adam' } })).to.be.rejectedWith(
        Error,
        'Oops!',
      );
    });

    it('in beforeFindAfterOptions hook returns error', async () => {
      User.beforeFindAfterOptions(() => {
        throw new Error('Oops!');
      });

      await expect(User.findOne({ where: { username: 'adam' } })).to.be.rejectedWith(
        Error,
        'Oops!',
      );
    });

    it('in afterFind hook returns error', async () => {
      User.afterFind(() => {
        throw new Error('Oops!');
      });

      await expect(User.findOne({ where: { username: 'adam' } })).to.be.rejectedWith(
        Error,
        'Oops!',
      );
    });
  });
});
