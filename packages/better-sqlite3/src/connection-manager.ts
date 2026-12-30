import type { AbstractSqliteConnectionOptions } from '@sequelize/abstract-sqlite';
import { AbstractSqliteConnectionManager } from '@sequelize/abstract-sqlite';
import type { AbstractConnection, ConnectionOptions } from '@sequelize/core';
import { ConnectionError } from '@sequelize/core';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import type BetterSqlite3 from 'better-sqlite3';
import type { BetterSqlite3Dialect } from './dialect.js';

const debug = logger.debugContext('connection:better-sqlite3');

export interface BetterSqlite3Connection extends AbstractConnection, BetterSqlite3.Database {}

export interface BetterSqlite3ConnectionOptions extends AbstractSqliteConnectionOptions {
  /**
   * If true, the database is opened in read-only mode, and connecting fails if it does not exist.
   *
   * @default false
   */
  readOnly?: boolean;
}

export class BetterSqlite3ConnectionManager extends AbstractSqliteConnectionManager<
  BetterSqlite3Dialect,
  BetterSqlite3Connection
> {
  async connect(
    options: ConnectionOptions<BetterSqlite3Dialect>,
  ): Promise<BetterSqlite3Connection> {
    const readOnly = options.readOnly ?? false;
    // better-sqlite3 trims the filename too, so " :memory: " is a temporary database
    const storage = await this.prepareStorage(
      { ...options, ...(options.storage && { storage: options.storage.trim() }) },
      !readOnly,
    );

    const { default: Database } = await import('better-sqlite3');

    try {
      const connection: BetterSqlite3Connection = new Database(storage, {
        readonly: readOnly,
        timeout: 0,
      });

      const foreignKeys = this.dialect.options.foreignKeys !== false;
      connection.pragma(`foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);

      debug('sqlite connection acquired');

      return connection;
    } catch (error) {
      throw new ConnectionError(error as Error);
    }
  }

  validate(connection: BetterSqlite3Connection): boolean {
    return connection.open;
  }

  async disconnect(connection: BetterSqlite3Connection): Promise<void> {
    if (!connection.open) {
      return;
    }

    connection.close();
    debug('sqlite connection released');
  }
}
