import type { AbstractSqliteDialectOptions } from '@sequelize/abstract-sqlite';
import { AbstractSqliteDialect } from '@sequelize/abstract-sqlite';
import type { Sequelize } from '@sequelize/core';
import { getSynchronizedTypeKeys } from '@sequelize/utils';
import type { Sqlite3Module, SqliteConnectionOptions } from './connection-manager.js';
import { SqliteConnectionManager } from './connection-manager.js';
import { SqliteQuery } from './query.js';

export interface SqliteDialectOptions extends AbstractSqliteDialectOptions {
  /**
   * The sqlite3 library to use.
   * If not provided, the sqlite3 npm library will be used.
   * Must be compatible with the sqlite3 npm library API.
   *
   * Using this option should only be considered as a last resort,
   * as the Sequelize team cannot guarantee its compatibility.
   */
  sqlite3Module?: Sqlite3Module;
}

const DIALECT_OPTION_NAMES = getSynchronizedTypeKeys<SqliteDialectOptions>({
  foreignKeys: undefined,
  sqlite3Module: undefined,
});

const CONNECTION_OPTION_NAMES = getSynchronizedTypeKeys<SqliteConnectionOptions>({
  storage: undefined,
  password: undefined,
  mode: undefined,
});

export class SqliteDialect extends AbstractSqliteDialect<
  SqliteDialectOptions,
  SqliteConnectionOptions
> {
  readonly Query = SqliteQuery;
  readonly connectionManager: SqliteConnectionManager;

  constructor(sequelize: Sequelize, options: SqliteDialectOptions) {
    super(sequelize, 'sqlite3', options);

    this.connectionManager = new SqliteConnectionManager(this);
  }

  static getSupportedOptions() {
    return DIALECT_OPTION_NAMES;
  }

  static getSupportedConnectionOptions(): readonly string[] {
    return CONNECTION_OPTION_NAMES;
  }
}
