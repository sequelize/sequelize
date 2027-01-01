import type { TransactionOptions } from '@sequelize/core';
import { DataTypes, IsolationLevel, Sequelize } from '@sequelize/core';
import { MariaDbDialect } from '@sequelize/mariadb';
import { expect } from 'chai';

describe('Model.findOrCreate on MariaDB', () => {
  async function getRequestedIsolationLevel(
    sequelizeIsolationLevel?: IsolationLevel,
    options?: { isolationLevel: null },
  ) {
    const sequelize = new Sequelize({
      dialect: MariaDbDialect,
      isolationLevel: sequelizeIsolationLevel,
    });
    const User = sequelize.define('User', { name: DataTypes.STRING });

    const calls: Array<TransactionOptions | undefined> = [];
    sequelize.startUnmanagedTransaction = async transactionOptions => {
      calls.push(transactionOptions);
      throw new Error('stop');
    };

    await User.findOrCreate({ where: { name: 'a' }, ...options }).catch(() => {});
    expect(calls).to.have.length(1);

    return calls[0]?.isolationLevel;
  }

  it('uses READ COMMITTED when no isolation level is specified', async () => {
    expect(await getRequestedIsolationLevel()).to.equal(IsolationLevel.READ_COMMITTED);
  });

  it('does not override a specified isolation level', async () => {
    expect(await getRequestedIsolationLevel(IsolationLevel.REPEATABLE_READ)).to.equal(undefined);
    expect(await getRequestedIsolationLevel(undefined, { isolationLevel: null })).to.equal(null);
  });
});
