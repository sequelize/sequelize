import type { Sequelize } from '@sequelize/core';
import { AbstractDialect } from '@sequelize/core';
import { createNamedParamBindCollector } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/sql.js';
import * as DataTypes from './_internal/data-types-overrides.js';
import { SqliteQueryGenerator } from './query-generator.js';
import { SqliteQueryInterface } from './query-interface.js';

export interface AbstractSqliteDialectOptions {
  /**
   * If set to false, SQLite will not enforce foreign keys.
   *
   * @default true
   */
  foreignKeys?: boolean;
}

export interface AbstractSqliteConnectionOptions {
  /**
   * Path to the SQLite database file
   *
   * Special values:
   * - ':memory:': to use a temporary in-memory database.
   * - '': to create a temporary disk-based database.
   *
   * Note: temporary databases require the pool to have the following configuration:
   * - max size: 1
   * - idle timeout: Infinity
   * - max uses per resource: Infinity
   *
   * @default 'sequelize.sqlite' in your current working directory
   */
  storage?: string;
}

export abstract class AbstractSqliteDialect<
  Options extends AbstractSqliteDialectOptions = AbstractSqliteDialectOptions,
  ConnectionOptions extends AbstractSqliteConnectionOptions = AbstractSqliteConnectionOptions,
> extends AbstractDialect<Options, ConnectionOptions> {
  static supports = AbstractDialect.extendSupport({
    generatedColumns: { stored: true, virtual: true },
    DEFAULT: false,
    'DEFAULT VALUES': true,
    'UNION ALL': false,
    'RIGHT JOIN': false,
    returnValues: 'returning',
    bracketQuotedIdentifiers: true,
    inserts: {
      ignoreDuplicates: ' OR IGNORE',
      updateOnDuplicate: ' ON CONFLICT DO UPDATE SET',
      conflictFields: true,
      onConflictWhere: true,
    },
    index: {
      using: false,
      where: true,
      functionBased: true,
    },
    startTransaction: {
      useBegin: true,
      transactionType: true,
    },
    constraints: {
      foreignKeyChecksDisableable: true,
      add: false,
      remove: false,
    },
    createTable: {
      uniqueKeys: false,
    },
    groupedLimit: false,
    dataTypes: {
      CHAR: false,
      COLLATE_BINARY: true,
      CITEXT: true,
      DECIMAL: false,
      // sqlite3 doesn't give us a way to do sql type-based parsing, *and* returns bigints as js numbers.
      // issue: https://github.com/TryGhost/node-sqlite3/issues/922
      BIGINT: false,
      JSON: true,
    },
    // TODO: add support for JSON operations https://www.sqlite.org/json1.html (bundled in sqlite3)
    //  be careful: json_extract, ->, and ->> don't have the exact same meanings as mysql & mariadb
    jsonOperations: false,
    jsonExtraction: {
      unquoted: false,
      quoted: false,
    },
    truncate: {
      restartIdentity: false,
    },
    delete: {
      limit: false,
    },
  });

  readonly queryGenerator: SqliteQueryGenerator;
  readonly queryInterface: SqliteQueryInterface;

  constructor(sequelize: Sequelize, name: string, options: Options) {
    super({
      identifierDelimiter: '`',
      options,
      dataTypeOverrides: DataTypes,
      sequelize,
      minimumDatabaseVersion: '3.8.0',
      dataTypesDocumentationUrl: 'https://www.sqlite.org/datatype3.html',
      name,
    });

    this.queryGenerator = new SqliteQueryGenerator(this);
    this.queryInterface = new SqliteQueryInterface(this);
  }

  parseConnectionUrl(): ConnectionOptions {
    throw new Error(
      'The "url" option is not supported in SQLite. Please use the "storage" option instead.',
    );
  }

  createBindCollector() {
    return createNamedParamBindCollector('$');
  }

  getDefaultSchema(): string {
    // Our SQLite implementation doesn't support schemas
    return '';
  }
}
