import { Sequelize } from '@sequelize/core';
import * as SequelizeSqlite3 from '@sequelize/sqlite3';
import { SqliteDialect } from '@sequelize/sqlite3';
import { expect } from 'chai';
import Sqlite3 from 'sqlite3';

describe('SqliteConnectionManager#getConnection', () => {
  async function acquireFilename(storage: string): Promise<string> {
    const sequelize = new Sequelize({
      dialect: SqliteDialect,
      storage,
      pool: { max: 1, idle: Infinity },
    });

    try {
      const connection = await sequelize.pool.acquire();

      return connection.filename;
    } finally {
      await sequelize.close();
    }
  }

  it('forwards an empty string storage to create a temporary disk-based database', async () => {
    expect(await acquireFilename('')).to.equal('');
  });

  it('supports :memory: database', async () => {
    expect(await acquireFilename(':memory:')).to.equal(':memory:');
  });
});

describe('OPEN_* constants', () => {
  for (const name of [
    'OPEN_CREATE',
    'OPEN_FULLMUTEX',
    'OPEN_PRIVATECACHE',
    'OPEN_READONLY',
    'OPEN_READWRITE',
    'OPEN_SHAREDCACHE',
    'OPEN_URI',
  ] as const) {
    it(`exports ${name}`, () => {
      expect(SequelizeSqlite3[name]).to.be.a('number').and.to.equal(Sqlite3[name]);
    });
  }
});
