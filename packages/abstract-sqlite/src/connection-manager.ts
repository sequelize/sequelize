import type { AbstractConnection } from '@sequelize/core';
import { AbstractConnectionManager } from '@sequelize/core';
import { checkFileExists } from '@sequelize/utils/node';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AbstractSqliteConnectionOptions, AbstractSqliteDialect } from './dialect.js';

export abstract class AbstractSqliteConnectionManager<
  Dialect extends AbstractSqliteDialect<any, any>,
  TConnection extends AbstractConnection,
> extends AbstractConnectionManager<Dialect, TConnection> {
  /**
   * Validates that the pool is compatible with the requested storage, and creates the parent folder of the database file if necessary.
   *
   * @param options
   * @param canCreate Whether the connection is allowed to create the database file
   * @returns The storage to connect to
   */
  protected async prepareStorage(
    options: AbstractSqliteConnectionOptions,
    canCreate: boolean,
  ): Promise<string> {
    // Using ?? instead of || is important because an empty string signals to SQLite to create a temporary disk-based database.
    const storage = options.storage ?? path.join(process.cwd(), 'sequelize.sqlite');
    const inMemory = storage === ':memory:';

    const isTemporaryStorage = inMemory || storage === '';
    if (isTemporaryStorage) {
      const pool = this.sequelize.pool;
      const writePool = pool.write;

      // @ts-expect-error -- PR sequelize-pool to expose `idleTimeoutMillis`
      if (writePool.idleTimeoutMillis !== Infinity) {
        throw new Error(`SQLite is configured to use a temporary database, but the pool is configured to close idle connections, which would lead to data loss while the application is running.
To fix this, set the pool's idleTimeoutMillis to Infinity, or use a non-temporary database.`);
      }

      // @ts-expect-error -- PR sequelize-pool to expose `maxUsesPerResource`
      if (writePool.maxUsesPerResource !== Infinity) {
        // @ts-expect-error -- PR sequelize-pool to expose `maxUsesPerResource`
        throw new Error(`SQLite is configured to use a temporary database, but the pool is configured to close connections after ${writePool.maxUsesPerResources}, which would lead to data loss while the application is running.
To fix this, set the pool's maxUsesPerResource to Infinity, or use a non-temporary database.`);
      }

      if (writePool.maxSize !== 1) {
        throw new Error(`SQLite is configured to use a temporary database, but the pool is configured to allow more than one connection, which would create separate temporary databases.
To fix this, set the pool's maxSize to 1, or use a non-temporary database.`);
      }

      if (pool.read) {
        throw new Error(`SQLite is configured to use a temporary database, but read-replication is enabled, which would read a different temporary database.
To fix this, disable read replication, or use a non-temporary database.`);
      }
    }

    const storageDir = path.dirname(storage);

    if (!isTemporaryStorage && canCreate && !(await checkFileExists(storageDir))) {
      // automatic path provision for `options.storage`
      await fs.mkdir(storageDir, { recursive: true });
    }

    return storage;
  }
}
