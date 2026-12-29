import { BetterSqlite3Dialect } from '@sequelize/better-sqlite3';
import { Sequelize } from '@sequelize/core';
import { expect } from 'chai';

describe('BetterSqlite3ConnectionManager', () => {
  for (const storage of ['', '  ', ':memory:', ' :memory: ']) {
    it(`rejects a pool that closes idle connections if storage is ${JSON.stringify(storage)}`, async () => {
      const sequelize = new Sequelize({
        dialect: BetterSqlite3Dialect,
        storage,
        pool: { max: 1, idle: 1000 },
      });

      const error = await sequelize.query('SELECT 1').catch((error_: unknown) => error_);
      await sequelize.close();

      expect(error).to.be.instanceOf(Error);
      expect((error as Error).message).to.include('configured to use a temporary database');
    });
  }
});
