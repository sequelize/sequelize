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

describe('Hooks#validate', () => {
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

  describe('#create', () => {
    it('should return the user', async () => {
      User.beforeValidate(user => {
        user.username = 'Bob';
        user.mood = 'happy';
      });

      User.afterValidate(user => {
        user.username = 'Toni';
      });

      // @ts-expect-error -- the hooks replace the invalid values
      const user = await User.create({ mood: 'ecstatic' });
      expect(user.mood).to.equal('happy');
      expect(user.username).to.equal('Toni');
    });
  });

  describe('#3534, hooks modifications', () => {
    it('fields modified in hooks are saved', async () => {
      User.afterValidate(user => {
        if (!user.username || user.username.length < 5) {
          user.username = 'Samorost 3';
        }
      });

      User.beforeValidate(user => {
        user.mood = user.mood || 'neutral';
      });

      const user = await User.create({ username: 'T', mood: 'neutral' });
      expect(user.mood).to.equal('neutral');
      expect(user.username).to.equal('Samorost 3');

      // change attributes
      user.mood = 'sad';
      user.username = 'Samorost Good One';

      const uSaved0 = await user.save();
      expect(uSaved0.mood).to.equal('sad');
      expect(uSaved0.username).to.equal('Samorost Good One');

      // change attributes, expect to be replaced by hooks
      uSaved0.username = 'One';

      const uSaved = await uSaved0.save();
      // attributes were replaced by hooks ?
      expect(uSaved.mood).to.equal('sad');
      expect(uSaved.username).to.equal('Samorost 3');
      const uFetched0 = await User.findByPk(uSaved.id, { rejectOnEmpty: true });
      expect(uFetched0.mood).to.equal('sad');
      expect(uFetched0.username).to.equal('Samorost 3');

      uFetched0.mood = null;
      uFetched0.username = 'New Game is Needed';

      const uFetchedSaved0 = await uFetched0.save();
      expect(uFetchedSaved0.mood).to.equal('neutral');
      expect(uFetchedSaved0.username).to.equal('New Game is Needed');

      const uFetched = await User.findByPk(uFetchedSaved0.id, { rejectOnEmpty: true });
      expect(uFetched.mood).to.equal('neutral');
      expect(uFetched.username).to.equal('New Game is Needed');

      // expect to be replaced by hooks
      uFetched.username = 'New';
      uFetched.mood = 'happy';
      const uFetchedSaved = await uFetched.save();
      expect(uFetchedSaved.mood).to.equal('happy');
      expect(uFetchedSaved.username).to.equal('Samorost 3');
    });
  });

  describe('on error', () => {
    it('should emit an error from after hook', async () => {
      User.afterValidate(user => {
        // @ts-expect-error -- testing an invalid value
        user.mood = 'ecstatic';
        throw new Error('Whoops! Changed user.mood!');
      });

      await expect(User.create({ username: 'Toni', mood: 'happy' })).to.be.rejectedWith(
        'Whoops! Changed user.mood!',
      );
    });

    it('should call validationFailed hook', async () => {
      const validationFailedHook = sinon.spy();

      User.validationFailed(validationFailedHook);

      // @ts-expect-error -- username is required

      await expect(User.create({ mood: 'happy' })).to.be.rejected;
      expect(validationFailedHook).to.have.been.calledOnce;
    });

    it('should not replace the validation error in validationFailed hook by default', async () => {
      const validationFailedHook = sinon.stub();

      User.validationFailed(validationFailedHook);

      // @ts-expect-error -- username is required

      const err = await expect(User.create({ mood: 'happy' })).to.be.rejected;
      expect(err.name).to.equal('SequelizeValidationError');
    });

    it('should replace the validation error if validationFailed hook creates a new error', async () => {
      const validationFailedHook = sinon.stub().throws(new Error('Whoops!'));

      User.validationFailed(validationFailedHook);

      // @ts-expect-error -- username is required

      const err = await expect(User.create({ mood: 'happy' })).to.be.rejected;
      expect(err.message).to.equal('Whoops!');
    });
  });
});
