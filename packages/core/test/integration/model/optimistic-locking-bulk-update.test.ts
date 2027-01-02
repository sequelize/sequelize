import type {
  BelongsToManyAddAssociationMixin,
  CreationOptional,
  HasManyAddAssociationMixin,
  HasManyRemoveAssociationMixin,
  HasManySetAssociationsMixin,
  InferAttributes,
  InferCreationAttributes,
} from '@sequelize/core';
import { DataTypes, Model, OptimisticLockError } from '@sequelize/core';
import {
  Attribute,
  BeforeUpdate,
  BelongsToMany,
  HasMany,
  NotNull,
  Table,
} from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

describe('Optimistic locking with Model.update', () => {
  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    @Table({ version: 'lockVersion', underscored: true })
    class Account extends Model<InferAttributes<Account>, InferCreationAttributes<Account>> {
      declare id: CreationOptional<number>;
      declare lockVersion: CreationOptional<number>;

      @Attribute(DataTypes.INTEGER)
      @NotNull
      declare number: number;

      @Attribute(DataTypes.INTEGER)
      declare copy: number | null;

      @Attribute(DataTypes.INTEGER)
      declare ownerId: number | null;

      @BeforeUpdate
      static setCopy(account: Account) {
        account.copy = account.number + (account.ownerId ?? 0);
      }
    }

    class Owner extends Model<InferAttributes<Owner>, InferCreationAttributes<Owner>> {
      declare id: CreationOptional<number>;

      @HasMany(() => Account, 'ownerId')
      declare accounts?: Account[];

      declare addAccount: HasManyAddAssociationMixin<Account, number>;
      declare setAccounts: HasManySetAssociationsMixin<Account, number>;
      declare removeAccount: HasManyRemoveAssociationMixin<Account, number>;
    }

    @Table({ version: true })
    class Membership extends Model<
      InferAttributes<Membership>,
      InferCreationAttributes<Membership>
    > {
      declare version: CreationOptional<number>;
      declare userId: number;
      declare groupId: number;

      @Attribute(DataTypes.STRING)
      declare role: string | null;
    }

    class Group extends Model<InferAttributes<Group>, InferCreationAttributes<Group>> {
      declare id: CreationOptional<number>;
    }

    class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
      declare id: CreationOptional<number>;

      @BelongsToMany(() => Group, {
        through: () => Membership,
        foreignKey: 'userId',
        otherKey: 'groupId',
      })
      declare groups?: Group[];

      declare addGroup: BelongsToManyAddAssociationMixin<Group, number>;
    }

    sequelize.addModels([Account, Owner, Membership, Group, User]);
    await sequelize.sync({ force: true });

    return { Account, Owner, Membership, Group, User };
  });

  it('increments the version of every updated row', async () => {
    const { Account } = vars;
    const [account1, account2, account3] = await Promise.all([
      Account.create({ number: 1 }),
      Account.create({ number: 1 }),
      Account.create({ number: 5 }),
    ]);
    await account2.update({ copy: 1 });

    await Account.update({ number: 2 }, { where: { number: 1 } });

    await Promise.all([account1.reload(), account2.reload(), account3.reload()]);
    expect([account1.number, account1.lockVersion]).to.deep.equal([2, 1]);
    expect([account2.number, account2.lockVersion]).to.deep.equal([2, 2]);
    expect([account3.number, account3.lockVersion]).to.deep.equal([5, 0]);
  });

  it('prevents instances loaded before the update from being saved', async () => {
    const { Account } = vars;
    const account = await Account.create({ number: 1 });

    await Account.update({ number: 2 }, { where: { id: account.id } });

    await expect(account.update({ number: 3 })).to.be.rejectedWith(OptimisticLockError);
  });

  it('increments the version when the "fields" option is used', async () => {
    const { Account } = vars;
    const account = await Account.create({ number: 1 });

    await Account.update({ number: 2 }, { where: { id: account.id }, fields: ['number'] });

    await account.reload();
    expect(account.lockVersion).to.equal(1);
  });

  it('uses the version of the values if there is one', async () => {
    const { Account } = vars;
    const account = await Account.create({ number: 1 });

    await Account.update({ number: 2, lockVersion: 10 }, { where: { id: account.id } });

    await account.reload();
    expect(account.lockVersion).to.equal(10);
  });

  it('gives the new version to the instances of individual hooks', async () => {
    const { Account } = vars;
    const account = await Account.create({ number: 1 });

    const [, instances] = (await Account.update(
      { number: 2 },
      { where: { id: account.id }, individualHooks: true },
    )) as unknown as [number, Array<InstanceType<typeof Account>>];

    expect(instances[0].lockVersion).to.equal(1);
    await account.reload();
    expect([account.copy, account.lockVersion]).to.deep.equal([2, 1]);
    // the instance is not stale
    await instances[0].update({ number: 3 });
    expect(instances[0].lockVersion).to.equal(2);
  });

  it('uses the version of the values if individual hooks are used and the version did not change', async () => {
    const { Account } = vars;
    const account = await Account.create({ number: 1 });

    await Account.update(
      { number: 2, lockVersion: 0 },
      { where: { id: account.id }, individualHooks: true },
    );

    await account.reload();
    expect([account.number, account.lockVersion]).to.deep.equal([2, 0]);
  });

  it('writes the version of the values if the row was updated after it was loaded for the individual hooks', async () => {
    const { Account } = vars;
    const account = await Account.create({ number: 1 });

    const removeHook = Account.hooks.addListener('beforeUpdate', async () => {
      removeHook();
      await Account.update({ number: 10 }, { where: { id: account.id } });
    });

    await Account.update(
      { number: 2, lockVersion: 0 },
      { where: { id: account.id }, individualHooks: true },
    );

    await account.reload();
    expect([account.number, account.lockVersion]).to.deep.equal([2, 0]);
  });

  it('does not give the new version to instances that were not updated', async () => {
    const { Account } = vars;
    const account = await Account.create({ number: 1 });

    // the row is saved by someone else after it was loaded for the individual hooks
    const removeHook = Account.hooks.addListener('beforeUpdate', async () => {
      removeHook();
      await Account.update({ number: 10 }, { where: { id: account.id } });
    });

    const [affectedRows, instances] = (await Account.update(
      { number: 2 },
      { where: { id: account.id, lockVersion: 0 }, individualHooks: true },
    )) as unknown as [number, Array<InstanceType<typeof Account>>];

    expect(affectedRows).to.equal(0);
    expect(instances[0].lockVersion).to.equal(0);
    await expect(instances[0].update({ number: 3 })).to.be.rejectedWith(OptimisticLockError);
    await account.reload();
    expect(account.number).to.equal(10);
  });

  it('increments the version once when individual hooks change the rows differently', async () => {
    const { Account } = vars;
    const { id: ownerId } = await vars.Owner.create();
    const [account1, account2] = await Promise.all([
      Account.create({ number: 1 }),
      Account.create({ number: 1, ownerId }),
    ]);

    await Account.update({ number: 2 }, { where: { number: 1 }, individualHooks: true });

    await Promise.all([account1.reload(), account2.reload()]);
    expect([account1.lockVersion, account2.lockVersion]).to.deep.equal([1, 1]);
  });

  if (sequelize.dialect.supports.returnValues) {
    it('returns the new version', async () => {
      const { Group, Membership, User } = vars;
      const [user, group] = await Promise.all([User.create(), Group.create()]);
      await user.addGroup(group, { through: { role: 'member' } });

      // The version of this model has no custom column name: SQL Server does not map the returned columns to attributes
      const [, instances] = await Membership.update(
        { role: 'editor' },
        { where: { userId: user.id }, returning: true },
      );

      expect(instances[0].version).to.equal(1);
    });
  }

  it('does not make the instances passed to HasMany associations stale', async () => {
    const { Account, Owner } = vars;
    const owner = await Owner.create();
    const account = await Account.create({ number: 1 });

    await owner.addAccount(account);
    await account.update({ number: 2 });
    await owner.removeAccount(account);
    await account.update({ number: 3 });
    await owner.setAccounts([account]);
    await account.update({ number: 4 });

    await account.reload();
    expect([account.number, account.ownerId]).to.deep.equal([4, owner.id]);
  });

  it('does not make the through instances of BelongsToMany associations stale', async () => {
    const { Group, Membership, User } = vars;
    const [user, group] = await Promise.all([User.create(), Group.create()]);
    await user.addGroup(group, { through: { role: 'member' } });
    const membership = await Membership.findOne({ rejectOnEmpty: true });

    await user.addGroup(group, { through: { role: 'editor' } });
    await membership.update({ role: 'admin' });

    await membership.reload();
    expect([membership.role, membership.version]).to.deep.equal(['admin', 1]);
  });
});
