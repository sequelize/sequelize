import type { BetterSqlite3Connection } from '@sequelize/better-sqlite3';
import { BetterSqlite3Dialect } from '@sequelize/better-sqlite3';
import { DatabaseError, Sequelize } from '@sequelize/core';
import { expect } from 'chai';

describe('BetterSqlite3Query', () => {
  let sequelize: Sequelize<BetterSqlite3Dialect>;

  beforeEach(() => {
    sequelize = new Sequelize({
      dialect: BetterSqlite3Dialect,
      storage: ':memory:',
      pool: { max: 1, idle: Infinity, maxUses: Infinity },
      retry: { max: 1 },
    });
  });

  afterEach(async () => {
    await sequelize.close();
  });

  async function failOnce(code: string) {
    await sequelize.withConnection(async abstractConnection => {
      const connection = abstractConnection as BetterSqlite3Connection;
      const prepare = connection.prepare.bind(connection);
      connection.prepare = () => {
        connection.prepare = prepare;
        throw Object.assign(new Error('database is locked'), { code });
      };
    });
  }

  it('waits when another process is recovering the database', async () => {
    await failOnce('SQLITE_BUSY_RECOVERY');

    await sequelize.query('SELECT 1');
  });

  it('does not wait when the snapshot of the transaction is outdated', async () => {
    await failOnce('SQLITE_BUSY_SNAPSHOT');

    const error = await sequelize.query('SELECT 1').catch((error_: unknown) => error_);
    expect(error).to.be.instanceOf(DatabaseError);
  });
});
