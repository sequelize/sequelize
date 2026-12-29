import { DatabaseError, QueryTypes, Sequelize } from '@sequelize/core';
import type { NodeSqliteConnection } from '@sequelize/node-sqlite';
import { NodeSqliteDialect } from '@sequelize/node-sqlite';
import { expect } from 'chai';

describe('NodeSqliteQuery', () => {
  let sequelize: Sequelize<NodeSqliteDialect>;

  beforeEach(() => {
    sequelize = new Sequelize({
      dialect: NodeSqliteDialect,
      storage: ':memory:',
      pool: { max: 1, idle: Infinity, maxUses: Infinity },
      retry: { max: 1 },
    });
  });

  afterEach(async () => {
    await sequelize.close();
  });

  async function failOnce(errcode: number) {
    await sequelize.withConnection(async abstractConnection => {
      const connection = abstractConnection as NodeSqliteConnection;
      const prepare = connection.prepare.bind(connection);
      connection.prepare = () => {
        connection.prepare = prepare;
        throw Object.assign(new Error('database is locked'), { errcode });
      };
    });
  }

  it('waits when another process is recovering the database (SQLITE_BUSY_RECOVERY)', async () => {
    await failOnce(261);

    await sequelize.query('SELECT 1');
  });

  it('does not wait when the snapshot of the transaction is outdated (SQLITE_BUSY_SNAPSHOT)', async () => {
    await failOnce(517);

    const error = await sequelize.query('SELECT 1').catch((error_: unknown) => error_);
    expect(error).to.be.instanceOf(DatabaseError);
  });

  it('returns the number of changed rows of a query with a RETURNING clause', async () => {
    await sequelize.query('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)');
    await sequelize.query("INSERT INTO users VALUES (1, 'a'), (2, 'b'), (3, 'c')");

    const updated = await sequelize.query("UPDATE users SET name = 'd' WHERE id > 1 RETURNING id", {
      type: QueryTypes.BULKUPDATE,
    });
    const deleted = await sequelize.query('DELETE FROM users WHERE id = 2 RETURNING id', {
      type: QueryTypes.DELETE,
    });

    expect([updated, deleted]).to.deep.equal([2, 1]);
  });

  it('returns an unsafe rowid as a string', async () => {
    await sequelize.query('CREATE TABLE users (id INTEGER PRIMARY KEY)');

    const [, metadata] = await sequelize.query('REPLACE INTO users VALUES (9007199254740993)');

    expect(metadata).to.deep.equal({ changes: 1, lastID: '9007199254740993' });
  });
});
