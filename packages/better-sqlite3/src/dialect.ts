import type { AbstractSqliteDialectOptions } from '@sequelize/abstract-sqlite';
import { AbstractSqliteDialect } from '@sequelize/abstract-sqlite';
import type { Sequelize } from '@sequelize/core';
import { getSynchronizedTypeKeys } from '@sequelize/utils';
import type { BetterSqlite3ConnectionOptions } from './connection-manager.js';
import { BetterSqlite3ConnectionManager } from './connection-manager.js';
import { BetterSqlite3Query } from './query.js';

export interface BetterSqlite3DialectOptions extends AbstractSqliteDialectOptions {}

const DIALECT_OPTION_NAMES = getSynchronizedTypeKeys<BetterSqlite3DialectOptions>({
  foreignKeys: undefined,
});

const CONNECTION_OPTION_NAMES = getSynchronizedTypeKeys<BetterSqlite3ConnectionOptions>({
  storage: undefined,
  readOnly: undefined,
});

export class BetterSqlite3Dialect extends AbstractSqliteDialect<
  BetterSqlite3DialectOptions,
  BetterSqlite3ConnectionOptions
> {
  static supports = AbstractSqliteDialect.extendSupport({
    dataTypes: {
      BIGINT: true,
    },
  });

  readonly Query = BetterSqlite3Query;
  readonly connectionManager: BetterSqlite3ConnectionManager;

  constructor(sequelize: Sequelize, options: BetterSqlite3DialectOptions) {
    super(sequelize, 'better-sqlite3', options);

    this.connectionManager = new BetterSqlite3ConnectionManager(this);
  }

  static getSupportedOptions() {
    return DIALECT_OPTION_NAMES;
  }

  static getSupportedConnectionOptions(): readonly string[] {
    return CONNECTION_OPTION_NAMES;
  }
}
