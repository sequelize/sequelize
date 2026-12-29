import type { AbstractSqliteConnectionOptions } from '@sequelize/abstract-sqlite';
import { AbstractSqliteConnectionManager } from '@sequelize/abstract-sqlite';
import type { AbstractConnection, ConnectionOptions } from '@sequelize/core';
import { ConnectionError } from '@sequelize/core';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import * as Sqlite3 from 'sqlite3';
import type { SqliteDialect } from './dialect.js';

const debug = logger.debugContext('connection:sqlite3');

export type Sqlite3Module = typeof Sqlite3;

const CLOSED_SYMBOL = Symbol('closed');

export interface SqliteConnection extends AbstractConnection, Sqlite3.Database {
  // Not declared by sqlite3's typings
  filename: string;

  // Sequelize extension
  [CLOSED_SYMBOL]?: boolean;
}

export interface SqliteConnectionOptions extends AbstractSqliteConnectionOptions {
  /**
   * The mode to open the database connection with.
   *
   * An integer flag that can be a combination of the following values:
   * - OPEN_CREATE
   * - OPEN_READONLY
   * - OPEN_READWRITE
   * - OPEN_SHAREDCACHE
   * - OPEN_PRIVATECACHE
   * - OPEN_FULLMUTEX
   * - OPEN_URI
   *
   * This package exports each of these values
   *
   * @example
   * ```ts #mode +imports
   * import { Sequelize } from '@sequelize/core';
   * import { OPEN_CREATE, OPEN_READWRITE, SqliteDialect } from '@sequelize/sqlite3';
   *
   * new Sequelize({
   *   dialect: SqliteDialect,
   *   storage: 'db.sqlite',
   *   mode: OPEN_CREATE | OPEN_READWRITE,
   * });
   * ```
   */
  mode?: number;

  /**
   * The "PRAGMA KEY" password to use for the connection.
   */
  password?: string;
}

export {
  OPEN_CREATE,
  OPEN_FULLMUTEX,
  OPEN_PRIVATECACHE,
  OPEN_READONLY,
  OPEN_READWRITE,
  OPEN_SHAREDCACHE,
  OPEN_URI,
} from 'sqlite3';

export class SqliteConnectionManager extends AbstractSqliteConnectionManager<
  SqliteDialect,
  SqliteConnection
> {
  readonly #lib: Sqlite3Module;

  constructor(dialect: SqliteDialect) {
    super(dialect);

    this.#lib = this.dialect.options.sqlite3Module ?? Sqlite3;
  }

  async connect(options: ConnectionOptions<SqliteDialect>): Promise<SqliteConnection> {
    const defaultReadWriteMode = this.#lib.OPEN_READWRITE | this.#lib.OPEN_CREATE;
    const readWriteMode = options.mode ?? defaultReadWriteMode;

    const storage = await this.prepareStorage(
      options,
      (readWriteMode & this.#lib.OPEN_CREATE) !== 0,
    );

    const connection = await new Promise<SqliteConnection>((resolve, reject) => {
      const connectionInstance = new this.#lib.Database(
        storage,
        readWriteMode,
        (err: Error | null) => {
          if (err) {
            return void reject(new ConnectionError(err));
          }

          debug(`sqlite connection acquired`);

          resolve(connectionInstance);
        },
      ) as SqliteConnection;
    });

    if (options.password) {
      // Make it possible to define and use password for sqlite encryption plugin like sqlcipher
      connection.run(`PRAGMA KEY=${this.sequelize.escape(options.password)}`);
    }

    if (this.dialect.options.foreignKeys !== false) {
      // Make it possible to define and use foreign key constraints unless
      // explicitly disallowed. It's still opt-in per relation
      connection.run('PRAGMA FOREIGN_KEYS=ON');
    }

    return connection;
  }

  validate(connection: SqliteConnection): boolean {
    return !connection[CLOSED_SYMBOL];
  }

  async disconnect(connection: SqliteConnection): Promise<void> {
    if (connection[CLOSED_SYMBOL]) {
      return;
    }

    return new Promise((resolve, reject) => {
      connection.close(err => {
        if (err) {
          return reject(err);
        }

        debug(`sqlite connection released`);

        connection[CLOSED_SYMBOL] = true;

        resolve();
      });
    });
  }
}
