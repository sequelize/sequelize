import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import sinon from 'sinon';
import { createSingleTransactionalTestSequelizeInstance, sequelize } from '../support.js';

dayjs.extend(utc);

describe('Instance destroy', () => {
  if (sequelize.dialect.supports.transactions) {
    it('supports transactions', async () => {
      const customSequelize = await createSingleTransactionalTestSequelizeInstance(sequelize);

      const User = customSequelize.define('User', { username: DataTypes.STRING });

      await User.sync({ force: true });
      const user = await User.create({ username: 'foo' });
      const t = await customSequelize.startUnmanagedTransaction();
      await user.destroy({ transaction: t });
      const count1 = await User.count();
      const count2 = await User.count({ transaction: t });
      expect(count1).to.equal(1);
      expect(count2).to.equal(0);
      await t.rollback();
    });
  }

  it('does not set the deletedAt date in subsequent destroys if dao is paranoid', async () => {
    interface UserDestroyModel extends Model<
      InferAttributes<UserDestroyModel>,
      InferCreationAttributes<UserDestroyModel>
    > {
      name: string | null;
      bio: string | null;
      deletedAt: Date | null;
    }

    const UserDestroy = sequelize.define<
      UserDestroyModel,
      InferAttributes<UserDestroyModel, { omit: 'deletedAt' }>
    >(
      'UserDestroy',
      {
        name: DataTypes.STRING,
        bio: DataTypes.TEXT,
      },
      { paranoid: true },
    );

    await UserDestroy.sync({ force: true });
    const user = await UserDestroy.create({ name: 'hallo', bio: 'welt' });
    await user.destroy();
    await user.reload({ paranoid: false });
    const deletedAt = user.deletedAt;

    await user.destroy();
    await user.reload({ paranoid: false });
    expect(user.deletedAt).to.eql(deletedAt);
  });

  it('does not update deletedAt with custom default in subsequent destroys', async () => {
    interface ParanoidUserModel extends Model<
      InferAttributes<ParanoidUserModel>,
      InferCreationAttributes<ParanoidUserModel>
    > {
      username: string | null;
      deletedAt: CreationOptional<Date | null>;
    }

    const ParanoidUser = sequelize.define<ParanoidUserModel>(
      'ParanoidUser',
      {
        username: DataTypes.STRING,
        deletedAt: { type: DataTypes.DATE, defaultValue: new Date(0) },
      },
      { paranoid: true },
    );

    await ParanoidUser.sync({ force: true });

    const user1 = await ParanoidUser.create({
      username: 'username',
    });

    await user1.destroy();
    const deletedAt = user1.deletedAt;
    expect(deletedAt).to.be.ok;
    expect(deletedAt!.getTime()).to.be.ok;

    await user1.destroy();
    expect(user1).to.be.ok;
    expect(user1.deletedAt).to.be.ok;
    expect(user1.deletedAt!.toISOString()).to.equal(deletedAt!.toISOString());
  });

  it('deletes a record from the database if dao is not paranoid', async () => {
    const UserDestroy = sequelize.define('UserDestroy', {
      name: DataTypes.STRING,
      bio: DataTypes.TEXT,
    });

    await UserDestroy.sync({ force: true });
    const u = await UserDestroy.create({ name: 'hallo', bio: 'welt' });
    const users = await UserDestroy.findAll();
    expect(users.length).to.equal(1);
    await u.destroy();
    const users0 = await UserDestroy.findAll();
    expect(users0.length).to.equal(0);
  });

  it('allows updating soft deleted instance', async () => {
    interface ParanoidUserModel extends Model<
      InferAttributes<ParanoidUserModel>,
      InferCreationAttributes<ParanoidUserModel>
    > {
      username: string | null;
      deletedAt: Date | null;
    }

    const ParanoidUser = sequelize.define<
      ParanoidUserModel,
      InferAttributes<ParanoidUserModel, { omit: 'deletedAt' }>
    >(
      'ParanoidUser',
      {
        username: DataTypes.STRING,
      },
      { paranoid: true },
    );

    await ParanoidUser.sync({ force: true });

    const user2 = await ParanoidUser.create({
      username: 'username',
    });

    await user2.destroy();
    expect(user2.deletedAt).to.be.ok;
    const deletedAt = user2.deletedAt;
    user2.username = 'foo';
    const user0 = await user2.save();
    expect(user0.username).to.equal('foo');
    expect(user0.deletedAt).to.equal(deletedAt, 'should not update deletedAt');

    const user = await ParanoidUser.findOne({
      paranoid: false,
      where: {
        username: 'foo',
      },
      rejectOnEmpty: true,
    });

    expect(user).to.be.ok;
    expect(user.deletedAt).to.be.ok;
  });

  it('supports custom deletedAt field', async () => {
    interface ParanoidUserModel extends Model<
      InferAttributes<ParanoidUserModel>,
      InferCreationAttributes<ParanoidUserModel>
    > {
      username: string | null;
      destroyTime: Date | null;
      deletedAt: Date | null;
    }

    const ParanoidUser = sequelize.define<
      ParanoidUserModel,
      InferAttributes<ParanoidUserModel, { omit: 'deletedAt' }>
    >(
      'ParanoidUser',
      {
        username: DataTypes.STRING,
        destroyTime: DataTypes.DATE,
      },
      { paranoid: true, deletedAt: 'destroyTime' },
    );

    await ParanoidUser.sync({ force: true });

    const user1 = await ParanoidUser.create({
      username: 'username',
    });

    await user1.destroy();
    expect(user1.destroyTime).to.be.ok;
    expect(user1.deletedAt).to.not.be.ok;

    const user = await ParanoidUser.findOne({
      paranoid: false,
      where: {
        username: 'username',
      },
      rejectOnEmpty: true,
    });

    expect(user).to.be.ok;
    expect(user.destroyTime).to.be.ok;
    expect(user.deletedAt).to.not.be.ok;
  });

  it('supports custom deletedAt database column', async () => {
    interface ParanoidUserModel extends Model<
      InferAttributes<ParanoidUserModel>,
      InferCreationAttributes<ParanoidUserModel>
    > {
      username: string | null;
      deletedAt: Date | null;
    }

    const ParanoidUser = sequelize.define<ParanoidUserModel>(
      'ParanoidUser',
      {
        username: DataTypes.STRING,
        deletedAt: { type: DataTypes.DATE, field: 'deleted_at' },
      },
      { paranoid: true },
    );

    await ParanoidUser.sync({ force: true });

    const user1 = await ParanoidUser.create({
      username: 'username',
    });

    await user1.destroy();
    expect(user1.dataValues.deletedAt).to.be.ok;
    expect(user1.dataValues).to.not.have.property('deleted_at');

    const user = await ParanoidUser.findOne({
      paranoid: false,
      where: {
        username: 'username',
      },
      rejectOnEmpty: true,
    });

    expect(user).to.be.ok;
    expect(user.deletedAt).to.be.ok;
    expect(user).to.not.have.property('deleted_at');
  });

  it('supports custom deletedAt field and database column', async () => {
    interface ParanoidUserModel extends Model<
      InferAttributes<ParanoidUserModel>,
      InferCreationAttributes<ParanoidUserModel>
    > {
      username: string | null;
      destroyTime: Date | null;
    }

    const ParanoidUser = sequelize.define<ParanoidUserModel>(
      'ParanoidUser',
      {
        username: DataTypes.STRING,
        destroyTime: { type: DataTypes.DATE, field: 'destroy_time' },
      },
      { paranoid: true, deletedAt: 'destroyTime' },
    );

    await ParanoidUser.sync({ force: true });

    const user1 = await ParanoidUser.create({
      username: 'username',
    });

    await user1.destroy();
    expect(user1.dataValues.destroyTime).to.be.ok;
    expect(user1.dataValues).to.not.have.property('destroy_time');

    const user = await ParanoidUser.findOne({
      paranoid: false,
      where: {
        username: 'username',
      },
      rejectOnEmpty: true,
    });

    expect(user).to.be.ok;
    expect(user.destroyTime).to.be.ok;
    expect(user).to.not.have.property('destroy_time');
  });

  it('persists other model changes when soft deleting', async () => {
    interface ParanoidUserModel extends Model<
      InferAttributes<ParanoidUserModel>,
      InferCreationAttributes<ParanoidUserModel>
    > {
      username: string | null;
      deletedAt: Date | null;
    }

    const ParanoidUser = sequelize.define<
      ParanoidUserModel,
      InferAttributes<ParanoidUserModel, { omit: 'deletedAt' }>
    >(
      'ParanoidUser',
      {
        username: DataTypes.STRING,
      },
      { paranoid: true },
    );

    await ParanoidUser.sync({ force: true });

    const user4 = await ParanoidUser.create({
      username: 'username',
    });

    user4.username = 'foo';
    await user4.destroy();
    expect(user4.username).to.equal('foo');
    expect(user4.deletedAt).to.be.ok;
    const deletedAt = user4.deletedAt;

    const user2 = await ParanoidUser.findOne({
      paranoid: false,
      where: {
        username: 'foo',
      },
      rejectOnEmpty: true,
    });

    expect(user2).to.be.ok;
    expect(dayjs.utc(user2.deletedAt).startOf('second').toISOString()).to.equal(
      dayjs.utc(deletedAt).startOf('second').toISOString(),
    );
    expect(user2.username).to.equal('foo');
    const user1 = user2;
    // update model and delete again
    user1.username = 'bar';
    await user1.destroy();
    expect(dayjs.utc(user1.deletedAt).startOf('second').toISOString()).to.equal(
      dayjs.utc(deletedAt).startOf('second').toISOString(),
      'should not updated deletedAt when destroying multiple times',
    );

    const user = await ParanoidUser.findOne({
      paranoid: false,
      where: {
        username: 'bar',
      },
      rejectOnEmpty: true,
    });

    expect(user).to.be.ok;
    expect(dayjs.utc(user.deletedAt).startOf('second').toISOString()).to.equal(
      dayjs.utc(deletedAt).startOf('second').toISOString(),
    );
    expect(user.username).to.equal('bar');
  });

  it('is disallowed if no primary key is present', async () => {
    const Foo = sequelize.define('Foo', {}, { noPrimaryKey: true });
    await Foo.sync({ force: true });

    const instance = await Foo.create({});
    await expect(instance.destroy()).to.be.rejectedWith(
      'but the model does not have a primary key attribute definition.',
    );
  });

  it('allows sql logging of delete statements', async () => {
    const UserDelete = sequelize.define('UserDelete', {
      name: DataTypes.STRING,
      bio: DataTypes.TEXT,
    });

    const logging = sinon.spy();

    await UserDelete.sync({ force: true });
    const u = await UserDelete.create({ name: 'hallo', bio: 'welt' });
    const users = await UserDelete.findAll();
    expect(users.length).to.equal(1);
    await u.destroy({ logging });
    expect(logging.callCount).to.equal(1, 'should call logging');
    const sql = logging.firstCall.args[0];
    expect(sql).to.exist;
    expect(sql.toUpperCase()).to.include('DELETE');
  });

  it('allows sql logging of update statements', async () => {
    const UserDelete = sequelize.define(
      'UserDelete',
      {
        name: DataTypes.STRING,
        bio: DataTypes.TEXT,
      },
      { paranoid: true },
    );

    const logging = sinon.spy();

    await UserDelete.sync({ force: true });
    const u = await UserDelete.create({ name: 'hallo', bio: 'welt' });
    const users = await UserDelete.findAll();
    expect(users.length).to.equal(1);
    await u.destroy({ logging });
    expect(logging.callCount).to.equal(1, 'should call logging');
    const sql = logging.firstCall.args[0];
    expect(sql).to.exist;
    expect(sql.toUpperCase()).to.include('UPDATE');
  });

  it('should not call save hooks when soft deleting', async () => {
    const beforeSave = sinon.spy();
    const afterSave = sinon.spy();

    const ParanoidUser = sequelize.define(
      'ParanoidUser',
      {
        username: DataTypes.STRING,
      },
      {
        paranoid: true,
        hooks: {
          beforeSave,
          afterSave,
        },
      },
    );

    await ParanoidUser.sync({ force: true });

    const user0 = await ParanoidUser.create({
      username: 'username',
    });

    // clear out calls from .create
    beforeSave.resetHistory();
    afterSave.resetHistory();

    await user0.destroy();
    expect(beforeSave.callCount).to.equal(0, 'should not call beforeSave');
    expect(afterSave.callCount).to.equal(0, 'should not call afterSave');
    const user = user0;
    await user.destroy({ hooks: true });
    expect(beforeSave.callCount).to.equal(0, 'should not call beforeSave even if `hooks: true`');
    expect(afterSave.callCount).to.equal(0, 'should not call afterSave even if `hooks: true`');

    await user;
  });

  it('delete a record of multiple primary keys table', async () => {
    interface MultiPrimaryModel extends Model<
      InferAttributes<MultiPrimaryModel>,
      InferCreationAttributes<MultiPrimaryModel>
    > {
      bilibili: string;
      guruguru: string;
    }

    const MultiPrimary = sequelize.define<MultiPrimaryModel>('MultiPrimary', {
      bilibili: {
        type: DataTypes.STRING,
        primaryKey: true,
      },
      guruguru: {
        type: DataTypes.STRING,
        primaryKey: true,
      },
    });

    await MultiPrimary.sync({ force: true });
    await MultiPrimary.create({ bilibili: 'bl', guruguru: 'gu' });
    const m2 = await MultiPrimary.create({ bilibili: 'bl', guruguru: 'ru' });
    const ms = await MultiPrimary.findAll();
    expect(ms.length).to.equal(2);

    const logging = sinon.spy(sql => {
      expect(sql).to.exist;
      expect(sql.toUpperCase()).to.include('DELETE');
      expect(sql).to.include('ru');
      expect(sql).to.include('bl');
    });
    await m2.destroy({ logging });
    expect(logging).to.have.been.called;

    const ms0 = await MultiPrimary.findAll();
    expect(ms0.length).to.equal(1);
    expect(ms0[0].bilibili).to.equal('bl');
    expect(ms0[0].guruguru).to.equal('gu');
  });

  if (sequelize.dialect.supports.dataTypes.DATETIME.infinity) {
    it('converts Infinity in where clause to a timestamp', async () => {
      const Date = sequelize.define(
        'Date',
        {
          date: {
            type: DataTypes.DATE,
            primaryKey: true,
          },
          deletedAt: {
            type: DataTypes.DATE,
            defaultValue: Number.POSITIVE_INFINITY,
          },
        },
        { paranoid: true },
      );

      await sequelize.sync({ force: true });

      const date = await Date.build({ date: Number.POSITIVE_INFINITY }).save();

      await date.destroy();
    });
  }
});
