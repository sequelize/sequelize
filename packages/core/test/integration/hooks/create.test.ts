import type {
  BelongsToManyAddAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../support.js';

describe('Hooks#create', () => {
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

      User.beforeCreate(beforeHook);
      User.afterCreate(afterHook);
      User.beforeSave(beforeSave);
      User.afterSave(afterSave);

      await User.create({ username: 'Toni', mood: 'happy' });
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).to.have.been.calledOnce;
      expect(beforeSave).to.have.been.calledOnce;
      expect(afterSave).to.have.been.calledOnce;
    });
  });

  describe('on error', () => {
    it('should return an error from before', async () => {
      const beforeHook = sinon.spy();
      const beforeSave = sinon.spy();
      const afterHook = sinon.spy();
      const afterSave = sinon.spy();

      User.beforeCreate(() => {
        beforeHook();
        throw new Error('Whoops!');
      });
      User.afterCreate(afterHook);
      User.beforeSave(beforeSave);
      User.afterSave(afterSave);

      await expect(User.create({ username: 'Toni', mood: 'happy' })).to.be.rejected;
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).not.to.have.been.called;
      expect(beforeSave).not.to.have.been.called;
      expect(afterSave).not.to.have.been.called;
    });

    it('should return an error from after', async () => {
      const beforeHook = sinon.spy();
      const beforeSave = sinon.spy();
      const afterHook = sinon.spy();
      const afterSave = sinon.spy();

      User.beforeCreate(beforeHook);
      User.afterCreate(() => {
        afterHook();
        throw new Error('Whoops!');
      });
      User.beforeSave(beforeSave);
      User.afterSave(afterSave);

      await expect(User.create({ username: 'Toni', mood: 'happy' })).to.be.rejected;
      expect(beforeHook).to.have.been.calledOnce;
      expect(afterHook).to.have.been.calledOnce;
      expect(beforeSave).to.have.been.calledOnce;
      expect(afterSave).not.to.have.been.called;
    });
  });

  it('should not trigger hooks on parent when using N:M association setters', async () => {
    interface AModel extends Model<InferAttributes<AModel>, InferCreationAttributes<AModel>> {
      name: string | null;
      addB: BelongsToManyAddAssociationMixin<Model, number>;
    }

    const A = sequelize.define<AModel>('A', {
      name: DataTypes.STRING,
    });

    const B = sequelize.define('B', {
      name: DataTypes.STRING,
    });

    let hookCalled = 0;

    A.addHook('afterCreate', async () => {
      hookCalled++;
    });

    B.belongsToMany(A, { through: 'a_b' });
    A.belongsToMany(B, { through: 'a_b' });

    await sequelize.sync({ force: true });

    const [a, b] = await Promise.all([A.create({ name: 'a' }), B.create({ name: 'b' })]);

    await a.addB(b);
    expect(hookCalled).to.equal(1);
  });

  describe('preserves changes to instance', () => {
    it('beforeValidate', async () => {
      let hookCalled = 0;

      User.beforeValidate(user => {
        user.mood = 'happy';
        hookCalled++;
      });

      const user = await User.create({ mood: 'sad', username: 'leafninja' });
      expect(user.mood).to.equal('happy');
      expect(user.username).to.equal('leafninja');
      expect(hookCalled).to.equal(1);
    });

    it('afterValidate', async () => {
      let hookCalled = 0;

      User.afterValidate(user => {
        user.mood = 'neutral';
        hookCalled++;
      });

      const user = await User.create({ mood: 'sad', username: 'fireninja' });
      expect(user.mood).to.equal('neutral');
      expect(user.username).to.equal('fireninja');
      expect(hookCalled).to.equal(1);
    });

    it('beforeCreate', async () => {
      let hookCalled = 0;

      User.beforeCreate(user => {
        user.mood = 'happy';
        hookCalled++;
      });

      const user = await User.create({ username: 'akira' });
      expect(user.mood).to.equal('happy');
      expect(user.username).to.equal('akira');
      expect(hookCalled).to.equal(1);
    });

    it('beforeSave', async () => {
      let hookCalled = 0;

      User.beforeSave(user => {
        user.mood = 'happy';
        hookCalled++;
      });

      const user = await User.create({ username: 'akira' });
      expect(user.mood).to.equal('happy');
      expect(user.username).to.equal('akira');
      expect(hookCalled).to.equal(1);
    });

    it('beforeSave with beforeCreate', async () => {
      let hookCalled = 0;

      User.beforeCreate(user => {
        user.mood = 'sad';
        hookCalled++;
      });

      User.beforeSave(user => {
        user.mood = 'happy';
        hookCalled++;
      });

      const user = await User.create({ username: 'akira' });
      expect(user.mood).to.equal('happy');
      expect(user.username).to.equal('akira');
      expect(hookCalled).to.equal(2);
    });
  });
});
