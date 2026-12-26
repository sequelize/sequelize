import type { CreationOptional, InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { DataTypes, Model, OptimisticLockError } from '@sequelize/core';
import { Attribute, NotNull, Table } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support';

describe('Model#save with optimistic locking, when the version of the instance is unknown', () => {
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

    sequelize.addModels([Account]);
    await sequelize.sync({ force: true });

    return { Account };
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

  it('destroys an instance that was loaded without its version', async () => {
    const { id } = await vars.Account.create({ number: 1 });
    const account = await vars.Account.findByPk(id, { attributes: ['id'], rejectOnEmpty: true });

    await account.destroy();

    expect(await vars.Account.count()).to.equal(0);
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
});
