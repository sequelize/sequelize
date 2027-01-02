import type {
  CreationAttributes,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../support.js';

if (sequelize.dialect.supports.upserts) {
  describe('Hooks#upsert', () => {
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
          unique: true, // Either Primary Key/Unique Keys should be passed to upsert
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

        User.beforeUpsert(beforeHook);
        User.afterUpsert(afterHook);

        await User.upsert({ username: 'Toni', mood: 'happy' });
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        User.beforeUpsert(() => {
          beforeHook();
          throw new Error('Whoops!');
        });
        User.afterUpsert(afterHook);

        await expect(User.upsert({ username: 'Toni', mood: 'happy' })).to.be.rejected;
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).not.to.have.been.called;
      });

      it('should return an error from after', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        User.beforeUpsert(beforeHook);
        User.afterUpsert(() => {
          afterHook();
          throw new Error('Whoops!');
        });

        await expect(User.upsert({ username: 'Toni', mood: 'happy' })).to.be.rejected;
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).to.have.been.calledOnce;
      });
    });

    describe('preserves changes to values', () => {
      it('beforeUpsert', async () => {
        let hookCalled = 0;
        const valuesOriginal: CreationAttributes<UserModel> = {
          mood: 'sad',
          username: 'leafninja',
        };

        User.beforeUpsert(values => {
          values.mood = 'happy';
          hookCalled++;
        });

        await User.upsert(valuesOriginal);
        const persistedUser = await User.findOne({
          where: { username: 'leafninja' },
          rejectOnEmpty: true,
        });

        expect(valuesOriginal.mood).to.equal('happy');
        expect(persistedUser.mood).to.equal('happy');
        expect(hookCalled).to.equal(1);
      });

      it('beforeUpsert on update', async () => {
        let hookCalled = 0;

        User.beforeUpsert(values => {
          values.mood = 'happy';
          hookCalled++;
        });

        await User.create({ mood: 'sad', username: 'leafninja' });
        await User.upsert({ mood: 'neutral', username: 'leafninja' });
        const persistedUser = await User.findOne({
          where: { username: 'leafninja' },
          rejectOnEmpty: true,
        });

        expect(persistedUser.mood).to.equal('happy');
        expect(hookCalled).to.equal(1);
      });

      it('beforeUpsert keeps explicit fields limited on update', async () => {
        let hookCalled = 0;

        User.beforeUpsert(values => {
          values.mood = 'happy';
          hookCalled++;
        });

        await User.create({ mood: 'sad', username: 'leafninja' });
        await User.upsert({ mood: 'neutral', username: 'leafninja' }, { fields: ['username'] });
        const persistedUser = await User.findOne({
          where: { username: 'leafninja' },
          rejectOnEmpty: true,
        });

        expect(persistedUser.mood).to.equal('sad');
        expect(hookCalled).to.equal(1);
      });
    });
  });
}
