import type { AbstractSqliteDialectOptions } from '@sequelize/abstract-sqlite';
import { AbstractSqliteDialect } from '@sequelize/abstract-sqlite';
import type { Sequelize } from '@sequelize/core';
import { getSynchronizedTypeKeys } from '@sequelize/utils';
import type { NodeSqliteConnectionOptions } from './connection-manager.js';
import { NodeSqliteConnectionManager } from './connection-manager.js';
import { NodeSqliteQuery } from './query.js';

export interface NodeSqliteDialectOptions extends AbstractSqliteDialectOptions {}

const DIALECT_OPTION_NAMES = getSynchronizedTypeKeys<NodeSqliteDialectOptions>({
  foreignKeys: undefined,
});

const CONNECTION_OPTION_NAMES = getSynchronizedTypeKeys<NodeSqliteConnectionOptions>({
  storage: undefined,
  readOnly: undefined,
  allowExtension: undefined,
});

export class NodeSqliteDialect extends AbstractSqliteDialect<
  NodeSqliteDialectOptions,
  NodeSqliteConnectionOptions
> {
  static supports = AbstractSqliteDialect.extendSupport({
    dataTypes: {
      BIGINT: true,
    },
  });

  readonly Query = NodeSqliteQuery;
  readonly connectionManager: NodeSqliteConnectionManager;

  constructor(sequelize: Sequelize, options: NodeSqliteDialectOptions) {
    super(sequelize, 'node-sqlite', options);

    this.connectionManager = new NodeSqliteConnectionManager(this);
  }

  static getSupportedOptions() {
    return DIALECT_OPTION_NAMES;
  }

  static getSupportedConnectionOptions(): readonly string[] {
    return CONNECTION_OPTION_NAMES;
  }
}
