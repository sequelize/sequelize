import type { Options } from '@sequelize/core';
import { ConnectionError, DatabaseError, QueryTypes } from '@sequelize/core';
import type { NodeSqliteDialect } from '@sequelize/node-sqlite';
import { expect } from 'chai';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  createSequelizeInstance,
  destroySequelizeAfterTest,
  getSqliteDatabasePath,
  getTestDialect,
  getTestDialectClass,
  rand,
} from '../../support.js';

if (getTestDialect() === 'sqlite3') {
  describe('[SQLITE Specific] connection options', () => {
    function createInstance(options: Omit<Options<NodeSqliteDialect>, 'dialect'>) {
      const sequelize = createSequelizeInstance<NodeSqliteDialect>({
        pool: { max: 1, idle: Infinity, maxUses: Infinity },
        ...options,
      });
      destroySequelizeAfterTest(sequelize);

      return sequelize;
    }

    for (const storage of ['', ':memory:']) {
      it(`supports temporary databases (${JSON.stringify(storage)})`, async () => {
        const sequelize = createInstance({ storage });

        await sequelize.query('CREATE TABLE foo (bar TEXT)');

        expect(await sequelize.query('SELECT * FROM foo', { type: QueryTypes.SELECT })).to.be.empty;
      });
    }

    for (const foreignKeys of [undefined, true, false]) {
      it(`${foreignKeys === false ? 'does not enforce' : 'enforces'} foreign keys when foreignKeys is ${foreignKeys}`, async () => {
        const sequelize = createInstance({
          storage: ':memory:',
          ...(foreignKeys !== undefined && { foreignKeys }),
        });

        expect(
          await sequelize.query('PRAGMA foreign_keys', { type: QueryTypes.SELECT }),
        ).to.deep.equal([{ foreign_keys: foreignKeys === false ? 0 : 1 }]);
      });
    }

    const connectionOptions = (
      getTestDialectClass() as unknown as typeof NodeSqliteDialect
    ).getSupportedConnectionOptions();
    if (connectionOptions.includes('readOnly')) {
      it('does not create the database if readOnly is true', async () => {
        const directory = getSqliteDatabasePath(`read-only-${rand()}`);
        const sequelize = createInstance({
          storage: path.join(directory, 'db.sqlite'),
          readOnly: true,
        });

        await expect(sequelize.query('SELECT 1')).to.be.rejectedWith(ConnectionError);
        await expect(fs.stat(directory)).to.be.rejectedWith('ENOENT');
      });

      it('rejects writes if readOnly is true', async () => {
        const storage = getSqliteDatabasePath(`read-only-${rand()}.sqlite`);
        await createInstance({ storage }).query('CREATE TABLE foo (bar TEXT)');

        const sequelize = createInstance({ storage, readOnly: true });
        await sequelize.query('SELECT * FROM foo');

        await expect(sequelize.query('CREATE TABLE bar (baz TEXT)')).to.be.rejectedWith(
          DatabaseError,
          'attempt to write a readonly database',
        );
      });
    }
  });
}
