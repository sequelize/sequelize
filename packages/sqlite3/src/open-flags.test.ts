import * as SequelizeSqlite3 from '@sequelize/sqlite3';
import { expect } from 'chai';
import Sqlite3 from 'sqlite3';

describe('open flags', () => {
  for (const name of [
    'OPEN_CREATE',
    'OPEN_FULLMUTEX',
    'OPEN_PRIVATECACHE',
    'OPEN_READONLY',
    'OPEN_READWRITE',
    'OPEN_SHAREDCACHE',
    'OPEN_URI',
  ] as const) {
    it(`exports the same ${name} as sqlite3`, () => {
      expect(SequelizeSqlite3[name]).to.equal(Sqlite3[name]);
    });
  }
});
