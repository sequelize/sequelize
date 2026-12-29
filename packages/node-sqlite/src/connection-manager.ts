import type { AbstractSqliteConnectionOptions } from '@sequelize/abstract-sqlite';
import { AbstractSqliteConnectionManager } from '@sequelize/abstract-sqlite';
import type { AbstractConnection, ConnectionOptions } from '@sequelize/core';
import { ConnectionError } from '@sequelize/core';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import { DatabaseSync } from 'node:sqlite';
import type { NodeSqliteDialect } from './dialect.js';

const debug = logger.debugContext('connection:node-sqlite');

export interface NodeSqliteConnection extends AbstractConnection, DatabaseSync {}

export interface NodeSqliteConnectionOptions extends AbstractSqliteConnectionOptions {
  /**
   * If true, the database is opened in read-only mode, and connecting fails if it does not exist.
   *
   * @default false
   */
  readOnly?: boolean;

  /**
   * If true, SQLite extensions can be loaded through the `loadExtension` method of the connection.
   *
   * @default false
   */
  allowExtension?: boolean;
}

export class NodeSqliteConnectionManager extends AbstractSqliteConnectionManager<
  NodeSqliteDialect,
  NodeSqliteConnection
> {
  async connect(options: ConnectionOptions<NodeSqliteDialect>): Promise<NodeSqliteConnection> {
    const readOnly = options.readOnly ?? false;
    const storage = await this.prepareStorage(options, !readOnly);

    try {
      const connection: NodeSqliteConnection = new DatabaseSync(storage, {
        readOnly,
        allowExtension: options.allowExtension ?? false,
        enableForeignKeyConstraints: this.dialect.options.foreignKeys !== false,
      });

      debug('sqlite connection acquired');

      return connection;
    } catch (error) {
      throw new ConnectionError(error as Error);
    }
  }

  validate(connection: NodeSqliteConnection): boolean {
    return connection.isOpen;
  }

  async disconnect(connection: NodeSqliteConnection): Promise<void> {
    if (!connection.isOpen) {
      return;
    }

    connection.close();
    debug('sqlite connection released');
  }
}
