import type { CreationOptional, InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { DataTypes, Model, OptimisticLockError } from '@sequelize/core';
import { Attribute, NotNull, Table } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

describe('Optimistic locking, when the version of the instance is not loaded', () => {
  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    @Table({ version: 'lockVersion', underscored: true })
    class Account extends Model<InferAttributes<Account>, InferCreationAttributes<Account>> {
      declare id: CreationOptional<number>;
      declare lockVersion: CreationOptional<number>;

      @Attribute(DataTypes.INTEGER)
      @NotNull
      declare number: number;
    }

    @Table({ version: true, paranoid: true })
    class ParanoidAccount extends Model<
      InferAttributes<ParanoidAccount>,
      InferCreationAttributes<ParanoidAccount>
    > {
      declare id: CreationOptional<number>;
      declare version: CreationOptional<number>;
      declare deletedAt: Date | null;

      @Attribute(DataTypes.INTEGER)
      @NotNull
      declare number: number;
    }

    sequelize.addModels([Account, ParanoidAccount]);
    await sequelize.sync({ force: true });

    return { Account, ParanoidAccount };
  });

  it('saves an instance that was loaded without its version', async () => {
    const { id } = await vars.Account.create({ number: 1 });
    const account = await vars.Account.findByPk(id, {
      attributes: ['id', 'number'],
      rejectOnEmpty: true,
    });

    await account.update({ number: 2 });
    await account.update({ number: 3 });

    const reloaded = await vars.Account.findByPk(id, { rejectOnEmpty: true });
    expect(reloaded.number).to.equal(3);
    expect(reloaded.lockVersion).to.equal(2);
  });

  it('saves an instance that was built without its version', async () => {
    const { id } = await vars.Account.create({ number: 1 });
    const account = vars.Account.build({ id, number: 2 }, { isNewRecord: false });
    account.changed('number', true);

    await account.save();

    const reloaded = await vars.Account.findByPk(id, { rejectOnEmpty: true });
    expect(reloaded.number).to.equal(2);
    expect(reloaded.lockVersion).to.equal(1);
  });

  it('makes the other instances of the same row stale', async () => {
    const stale = await vars.Account.create({ number: 1 });
    const account = await vars.Account.findByPk(stale.id, {
      attributes: ['id', 'number'],
      rejectOnEmpty: true,
    });

    await account.update({ number: 2 });

    await expect(stale.update({ number: 3 })).to.be.rejectedWith(OptimisticLockError);
  });

  it('does not destroy the instance', async () => {
    const { id } = await vars.Account.create({ number: 1 });
    const account = await vars.Account.findByPk(id, { attributes: ['id'], rejectOnEmpty: true });

    await expect(account.destroy()).to.be.rejectedWith(
      '"destroy" cannot check whether this instance of Account is stale',
    );
    expect(await vars.Account.count()).to.equal(1);
  });

  it('does not destroy or restore the instance if the model is paranoid', async () => {
    const { id } = await vars.ParanoidAccount.create({ number: 1 });

    const active = await vars.ParanoidAccount.findByPk(id, {
      attributes: ['id', 'deletedAt'],
      rejectOnEmpty: true,
    });
    await expect(active.destroy()).to.be.rejectedWith(
      '"destroy" cannot check whether this instance of ParanoidAccount is stale',
    );
    expect(await vars.ParanoidAccount.count()).to.equal(1);

    await vars.ParanoidAccount.destroy({ where: { id } });
    const deleted = await vars.ParanoidAccount.findByPk(id, {
      attributes: ['id', 'deletedAt'],
      paranoid: false,
      rejectOnEmpty: true,
    });
    await expect(deleted.restore()).to.be.rejectedWith(
      '"restore" cannot check whether this instance of ParanoidAccount is stale',
    );
    expect(await vars.ParanoidAccount.count()).to.equal(0);
  });
});
