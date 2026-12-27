import type {
  AddConstraintOptions,
  AttributeOptions,
  ConstraintDescription,
  ConstraintType,
  DataType,
  DescribeTableOptions,
  QiDropAllTablesOptions,
  QueryRawOptions,
  RemoveColumnOptions,
  RemoveConstraintOptions,
  ShowConstraintsOptions,
  TableOrModel,
} from '@sequelize/core';
import {
  AbstractQueryInterface,
  BaseError,
  QueryTypes,
  TransactionNestMode,
  UnknownConstraintError,
} from '@sequelize/core';
import { isErrorWithStringCode } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/check.js';
import {
  noSchemaDelimiterParameter,
  noSchemaParameter,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/deprecations.js';
import { withSqliteForeignKeysOff } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/sql.js';
import semver from 'semver';
import type { SqliteDialect } from './dialect.js';
import { isPartialIndex, SqliteQueryInterfaceInternal } from './query-interface.internal.js';
import type { SqliteColumnsDescription } from './query-interface.types.js';

// SQLite writes renamed column names back into sqlite_master using double quotes.
function unquoteIdentifier(name: string): string {
  const quote = name[0];

  return name.slice(1, -1).replaceAll(quote + quote, quote);
}

// Read just the first parenthesized list. Commas inside quoted names, string
// literals or nested expressions do not separate columns or table constraints.
function splitSqlList(sql: string): string[] {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (const token of sql.matchAll(
    /`(?:[^`]|``)*`|"(?:[^"]|"")*"|'(?:[^']|'')*'|\[[^\]]*\]|[(),]/g,
  )) {
    if (token[0] === '(') {
      if (depth === 0) {
        start = token.index + 1;
      }

      depth++;
    } else if (token[0] === ')') {
      depth--;
      if (depth === 0) {
        parts.push(sql.slice(start, token.index).trim());
        break;
      }
    } else if (token[0] === ',' && depth === 1) {
      parts.push(sql.slice(start, token.index).trim());
      start = token.index + 1;
    }
  }

  return parts;
}

function parseColumnNames(definition: string): string[] {
  return splitSqlList(definition).map(column => {
    const name = /^(`(?:[^`]|``)+`|"(?:[^"]|"")+")/.exec(column);

    return name ? unquoteIdentifier(name[0]) : column.split(/\s+/)[0];
  });
}

function parseReferences(definition: string) {
  const reference = /\bREFERENCES\s+(`(?:[^`]|``)+`|"(?:[^"]|"")+")\s*(.*)/s.exec(definition);

  return {
    referencedTableSchema: '',
    referencedTableName: reference ? unquoteIdentifier(reference[1]) : '',
    referencedColumnNames: reference?.[2].startsWith('(') ? parseColumnNames(reference[2]) : [],
    deleteAction:
      definition.match(/ON DELETE (CASCADE|RESTRICT|SET NULL|SET DEFAULT|NO ACTION)/)?.[1] ?? '',
    updateAction:
      definition.match(/ON UPDATE (CASCADE|RESTRICT|SET NULL|SET DEFAULT|NO ACTION)/)?.[1] ?? '',
  };
}

export class SqliteQueryInterface<
  Dialect extends SqliteDialect = SqliteDialect,
> extends AbstractQueryInterface<Dialect> {
  readonly #internalQueryInterface: SqliteQueryInterfaceInternal;

  constructor(dialect: Dialect, internalQueryInterface?: SqliteQueryInterfaceInternal) {
    internalQueryInterface ??= new SqliteQueryInterfaceInternal(dialect);

    super(dialect, internalQueryInterface);
    this.#internalQueryInterface = internalQueryInterface;
  }

  async dropAllTables(options?: QiDropAllTablesOptions): Promise<void> {
    const skip = options?.skip || [];
    const allTables = await this.listTables(options);
    const tableNames = allTables.filter(tableName => !skip.includes(tableName.tableName));

    await withSqliteForeignKeysOff(this.sequelize, options, async () => {
      for (const table of tableNames) {
        // eslint-disable-next-line no-await-in-loop
        await this.dropTable(table, options);
      }
    });
  }

  async describeTable(
    tableName: TableOrModel,
    options?: DescribeTableOptions,
  ): Promise<SqliteColumnsDescription> {
    const table = this.queryGenerator.extractTableDetails(tableName);

    if (typeof options === 'string') {
      noSchemaParameter();
      table.schema = options;
    }

    if (typeof options === 'object' && options !== null) {
      if (options.schema) {
        noSchemaParameter();
        table.schema = options.schema;
      }

      if (options.schemaDelimiter) {
        noSchemaDelimiterParameter();
        table.delimiter = options.schemaDelimiter;
      }
    }

    const sql = this.queryGenerator.describeTableQuery(table);
    try {
      const data: SqliteColumnsDescription = await this.sequelize.queryRaw(sql, {
        ...options,
        type: QueryTypes.DESCRIBE,
      });
      /*
       * If no data is returned from the query, then the table name may be wrong.
       * Query generators that use information_schema for retrieving table info will just return an empty result set,
       * it will not throw an error like built-ins do (e.g. DESCRIBE on MySql).
       */
      if (Object.keys(data).length === 0) {
        throw new Error(
          `No description found for table ${table.tableName}${table.schema ? ` in schema ${table.schema}` : ''}. Check the table name and schema; remember, they _are_ case sensitive.`,
        );
      }

      // This is handled by copying indexes over,
      // we don't use "unique" because it creates an index with a name
      // we can't control
      for (const column of Object.values(data)) {
        column.unique = false;
      }

      const indexes = await this.showIndex(tableName, options);
      for (const index of indexes) {
        // A partial unique index only applies to the rows matching its WHERE clause
        if (isPartialIndex(index)) {
          continue;
        }

        for (const field of index.fields) {
          if (index.unique !== undefined) {
            data[field.attribute].unique = index.unique;
          }
        }
      }

      // Sqlite requires the foreign keys added to the column definitions
      // when describing a table as this is required in the replaceTableQuery
      const foreignKeys = await this.showConstraints(tableName, {
        ...options,
        constraintType: 'FOREIGN KEY',
      });
      for (const foreignKey of foreignKeys) {
        for (const [index, columnName] of foreignKey.columnNames!.entries()) {
          // Add constraints to column definition
          Object.assign(data[columnName], {
            references: {
              table: foreignKey.referencedTableName,
              key: foreignKey.referencedColumnNames!.at(index),
            },
            onUpdate: foreignKey.updateAction,
            onDelete: foreignKey.deleteAction,
          });
        }
      }

      return data;
    } catch (error) {
      if (
        error instanceof BaseError &&
        isErrorWithStringCode(error.cause) &&
        error.cause.code === 'ER_NO_SUCH_TABLE'
      ) {
        throw new Error(
          `No description found for table ${table.tableName}${table.schema ? ` in schema ${table.schema}` : ''}. Check the table name and schema; remember, they _are_ case sensitive.`,
        );
      }

      throw error;
    }
  }

  async addConstraint(tableName: TableOrModel, options: AddConstraintOptions): Promise<void> {
    if (!options.fields) {
      throw new Error('Fields must be specified through options.fields');
    }

    if (!options.type) {
      throw new Error('Constraint type must be specified through options.type');
    }

    const constraintSnippet = this.queryGenerator._TEMPORARY_getConstraintSnippet(
      tableName,
      options,
    );
    const describeCreateTableSql = this.queryGenerator.describeCreateTableQuery(tableName);
    const describeCreateTable = await this.sequelize.queryRaw(describeCreateTableSql, {
      ...options,
      raw: true,
      type: QueryTypes.SELECT,
    });

    if (!describeCreateTable.length || !('sql' in describeCreateTable[0])) {
      throw new Error('Unable to find constraints for table. Perhaps the table does not exist?');
    }

    let { sql: createTableSql } = describeCreateTable[0] as { sql: string };
    // Replace double quotes with backticks and ending ')' with constraint snippet
    createTableSql = createTableSql
      .replaceAll('"', '`')
      .replace(/\);?$/, `, ${constraintSnippet})`);

    const fields = await this.describeTable(tableName, options);
    const sql = this.queryGenerator._replaceTableQuery(tableName, fields, createTableSql);
    await this.#internalQueryInterface.executeQueriesSequentially(sql, { ...options, raw: true });
  }

  async removeConstraint(
    tableName: TableOrModel,
    constraintName: string,
    options?: RemoveConstraintOptions,
  ): Promise<void> {
    const describeCreateTableSql = this.queryGenerator.describeCreateTableQuery(tableName);
    const describeCreateTable = await this.sequelize.queryRaw(describeCreateTableSql, {
      ...options,
      raw: true,
      type: QueryTypes.SELECT,
    });

    if (!describeCreateTable.length || !('sql' in describeCreateTable[0])) {
      throw new Error('Unable to find constraints for table. Perhaps the table does not exist?');
    }

    const { sql: createTableSql } = describeCreateTable[0] as { sql: string };
    const constraints = await this.showConstraints(tableName, options);
    const constraint = constraints.find(c => c.constraintName === constraintName);

    if (!constraint) {
      const table = this.queryGenerator.extractTableDetails(tableName);
      throw new UnknownConstraintError({
        message: `Constraint ${constraintName} on table ${table.tableName} does not exist`,
        constraint: constraintName,
        table: table.tableName,
      });
    }

    constraint.constraintName = this.queryGenerator.quoteIdentifier(constraint.constraintName);
    let constraintSnippet = `, CONSTRAINT ${constraint.constraintName} ${constraint.constraintType} ${constraint.definition}`;

    if (constraint.constraintType === 'FOREIGN KEY') {
      constraintSnippet = `, CONSTRAINT ${constraint.constraintName} FOREIGN KEY`;
      const columns = constraint
        .columnNames!.map(columnName => this.queryGenerator.quoteIdentifier(columnName))
        .join(', ');
      const referenceTableName = this.queryGenerator.quoteTable(constraint.referencedTableName!);
      const referenceTableColumns = constraint
        .referencedColumnNames!.map(columnName => this.queryGenerator.quoteIdentifier(columnName))
        .join(', ');
      constraintSnippet += ` (${columns})`;
      constraintSnippet += ` REFERENCES ${referenceTableName} (${referenceTableColumns})`;
      constraintSnippet += constraint.updateAction ? ` ON UPDATE ${constraint.updateAction}` : '';
      constraintSnippet += constraint.deleteAction ? ` ON DELETE ${constraint.deleteAction}` : '';
    } else if (['PRIMARY KEY', 'UNIQUE'].includes(constraint.constraintType)) {
      constraintSnippet = `, CONSTRAINT ${constraint.constraintName} ${constraint.constraintType}`;
      const columns = constraint
        .columnNames!.map(columnName => this.queryGenerator.quoteIdentifier(columnName))
        .join(', ');
      constraintSnippet += ` (${columns})`;
    }

    const fields = await this.describeTable(tableName, options);
    // Replace double quotes with backticks and remove constraint snippet
    const sql = this.queryGenerator._replaceTableQuery(
      tableName,
      fields,
      createTableSql.replaceAll('"', '`').replace(constraintSnippet, ''),
    );
    await this.#internalQueryInterface.executeQueriesSequentially(sql, { ...options, raw: true });
  }

  async showConstraints(
    tableName: TableOrModel,
    options?: ShowConstraintsOptions,
  ): Promise<ConstraintDescription[]> {
    const describeCreateTableSql = this.queryGenerator.describeCreateTableQuery(tableName);
    const describeCreateTable = await this.sequelize.queryRaw(describeCreateTableSql, {
      ...options,
      raw: true,
      type: QueryTypes.SELECT,
    });

    if (!describeCreateTable.length || !('sql' in describeCreateTable[0])) {
      throw new Error('Unable to find constraints for table. Perhaps the table does not exist?');
    }

    const { sql: createTableSql } = describeCreateTable[0] as { sql: string };
    const match = /CREATE TABLE (?:`|'|")(\S+)(?:`|'|") (\(.+\))/s.exec(createTableSql);
    const data: ConstraintDescription[] = [];

    if (match) {
      const [, constraintTableName, attributeSQL] = match;
      const keys = [];
      const attributes = [];
      const constraints = [];
      const sqlAttributes = splitSqlList(attributeSQL);
      for (const attribute of sqlAttributes) {
        if (attribute.startsWith('CONSTRAINT')) {
          constraints.push(attribute);
        } else if (attribute.startsWith('PRIMARY KEY') || attribute.startsWith('FOREIGN KEY')) {
          keys.push(attribute);
        } else {
          attributes.push(attribute);
        }
      }

      for (const attribute of attributes) {
        const matchColumn = /^(`(?:[^`]|``)+`|"(?:[^"]|"")+")\s+(.+)/s.exec(attribute);
        if (!matchColumn) {
          continue;
        }

        const column = unquoteIdentifier(matchColumn[1]);
        const type = matchColumn[2];
        if (/\bPRIMARY KEY\b/.test(type)) {
          data.push({
            constraintSchema: '',
            constraintName: 'PRIMARY',
            constraintType: 'PRIMARY KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: [column],
          });
        } else if (/\bREFERENCES\b/.test(type)) {
          data.push({
            constraintSchema: '',
            constraintName: 'FOREIGN',
            constraintType: 'FOREIGN KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: [column],
            ...parseReferences(type),
          });
        } else if (/\bUNIQUE\b/.test(type)) {
          data.push({
            constraintSchema: '',
            constraintName: 'UNIQUE',
            constraintType: 'UNIQUE',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: [column],
          });
        } else if (/\bCHECK\b/.test(type)) {
          const definition = type.match(/CHECK (.+)/);

          data.push({
            constraintSchema: '',
            constraintName: 'CHECK',
            constraintType: 'CHECK',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: [column],
            definition: definition ? (definition[1] ?? '') : '',
          });
        }
      }

      for (const constraint of constraints) {
        const matchConstraint =
          /^CONSTRAINT\s+(`(?:[^`]|``)+`|"(?:[^"]|"")+"|'(?:[^']|'')+')\s+(PRIMARY KEY|FOREIGN KEY|CHECK|DEFAULT|UNIQUE)\s*(.+)/s.exec(
            constraint,
          );
        if (!matchConstraint) {
          continue;
        }

        const [, name, constraintType, definition] = matchConstraint;
        const constraintName = unquoteIdentifier(name);
        if (constraintType === 'PRIMARY KEY') {
          data.push({
            constraintSchema: '',
            constraintName,
            constraintType: 'PRIMARY KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: parseColumnNames(definition),
          });
        } else if (constraintType === 'FOREIGN KEY') {
          data.push({
            constraintSchema: '',
            constraintName,
            constraintType: 'FOREIGN KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: parseColumnNames(definition),
            ...parseReferences(definition),
          });
        } else if (['CHECK', 'DEFAULT', 'UNIQUE'].includes(constraintType)) {
          data.push({
            constraintSchema: '',
            constraintName,
            constraintType: constraintType as ConstraintType,
            tableSchema: '',
            tableName: constraintTableName,
            ...(constraintType !== 'CHECK' && { columnNames: parseColumnNames(definition) }),
            ...(constraintType !== 'UNIQUE' && { definition }),
          });
        }
      }

      for (const key of keys) {
        const columnNames = parseColumnNames(key);
        if (key.startsWith('PRIMARY KEY')) {
          data.push({
            constraintSchema: '',
            constraintName: 'PRIMARY',
            constraintType: 'PRIMARY KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames,
          });
        } else {
          data.push({
            constraintSchema: '',
            constraintName: 'FOREIGN',
            constraintType: 'FOREIGN KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames,
            ...parseReferences(key),
          });
        }
      }
    } else {
      throw new Error(`Could not parse constraints from SQL: ${createTableSql}`);
    }

    let constraintData = data;

    if (options?.columnName) {
      constraintData = constraintData.filter(constraint =>
        constraint.columnNames?.includes(options.columnName!),
      );
      constraintData = constraintData.map(constraint => {
        if (constraint.columnNames) {
          constraint.columnNames = constraint.columnNames.filter(
            column => column === options.columnName,
          );
        }

        return constraint;
      });
    }

    if (options?.constraintName) {
      constraintData = constraintData.filter(
        constraint => constraint.constraintName === options.constraintName,
      );
    }

    if (options?.constraintType) {
      constraintData = constraintData.filter(
        constraint => constraint.constraintType === options.constraintType,
      );
    }

    return constraintData;
  }

  /**
   * A wrapper that fixes SQLite's inability to remove columns from existing tables.
   * It will create a backup of the table, drop the table afterwards and create a
   * new table with the same name but without the obsolete column.
   *
   * @param tableName
   * @param removeColumn
   * @param options
   */
  async removeColumn(
    tableName: TableOrModel,
    removeColumn: string,
    options?: RemoveColumnOptions,
  ): Promise<void> {
    const fields = await this.describeTable(tableName, options);
    delete fields[removeColumn];

    await this.#internalQueryInterface.alterTableInternal(tableName, fields, options);
  }

  /**
   * A wrapper that fixes SQLite's inability to change columns from existing tables.
   * It will create a backup of the table, drop the table afterwards and create a
   * new table with the same name but with a modified version of the respective column.
   *
   * @param tableName
   * @param columnName
   * @param dataTypeOrOptions
   * @param options
   */
  async changeColumn(
    tableName: TableOrModel,
    columnName: string,
    dataTypeOrOptions: DataType | AttributeOptions,
    options?: QueryRawOptions,
  ): Promise<void> {
    const columns = await this.describeTable(tableName, options);
    if (!Object.hasOwn(columns, columnName)) {
      const table = this.queryGenerator.extractTableDetails(tableName);
      throw new Error(`Table ${table.tableName} doesn't have the column ${columnName}`);
    }

    for (const column of Object.values(columns)) {
      // This is handled by copying indexes over,
      // we don't use "unique" because it creates an index with a name
      // we can't control
      delete column.unique;
    }

    const { unique, ...attribute } = this.sequelize.normalizeAttribute(dataTypeOrOptions);
    const addUniqueKey = await this.#internalQueryInterface.needsUniqueKey(
      tableName,
      columnName,
      unique,
      options,
    );
    Object.assign(columns[columnName], attribute, addUniqueKey && { unique: true });

    await this.#internalQueryInterface.alterTableInternal(tableName, columns, options);
  }

  /**
   * Use native RENAME COLUMN where available. Dropping and recreating a parent
   * table can trigger ON DELETE actions on referencing tables.
   *
   * @param tableName
   * @param attrNameBefore
   * @param attrNameAfter
   * @param options
   */
  async renameColumn(
    tableName: TableOrModel,
    attrNameBefore: string,
    attrNameAfter: string,
    options?: QueryRawOptions,
  ): Promise<void> {
    const fields = await this.assertTableHasColumn(tableName, attrNameBefore, options);

    // An afterConnect hook can supply a connection before the version has been cached.
    const databaseVersion =
      this.sequelize.getDatabaseVersionIfExist() ?? (await this.fetchDatabaseVersion(options));
    if (semver.satisfies(databaseVersion, '>=3.25.0')) {
      const sql = this.queryGenerator.renameColumnQuery(tableName, attrNameBefore, attrNameAfter);
      await this.sequelize.queryRaw(sql, { ...options, raw: true });

      return;
    }

    fields[attrNameAfter] = { ...fields[attrNameBefore] };
    delete fields[attrNameBefore];

    const sql = this.queryGenerator._replaceColumnQuery(
      tableName,
      attrNameBefore,
      attrNameAfter,
      fields,
    );

    const savepoint = this.queryGenerator.quoteIdentifier('sequelize_rename_column');

    const recreateTable = async (queryOptions?: QueryRawOptions) => {
      const rawQueryOptions = { ...queryOptions, raw: true };

      await this.sequelize.queryRaw(`SAVEPOINT ${savepoint}`, rawQueryOptions);
      try {
        const indexes = await this.showIndex(tableName, queryOptions);
        if (indexes.some(isPartialIndex)) {
          // Rewriting a partial index predicate also requires native RENAME COLUMN.
          throw new Error(
            'Renaming a column with a partial index requires SQLite 3.25.0 or newer.',
          );
        }

        await this.#assertSafeColumnRebuild(tableName, rawQueryOptions);
        await this.#internalQueryInterface.executeQueriesSequentially(sql, rawQueryOptions);
      } catch (error) {
        await this.sequelize.queryRaw(`ROLLBACK TO ${savepoint}`, rawQueryOptions);

        throw error;
      } finally {
        await this.sequelize.queryRaw(`RELEASE ${savepoint}`, rawQueryOptions);
      }
    };

    if (
      options?.connection ||
      options?.transaction ||
      (options?.transaction === undefined && this.sequelize.getCurrentClsTransaction())
    ) {
      await recreateTable(options);
    } else {
      await this.sequelize.transaction(
        { nestMode: TransactionNestMode.separate },
        async transaction => recreateTable({ ...options, transaction }),
      );
    }
  }

  // SQLite < 3.25 cannot rename columns natively. Check inside the savepoint, since
  // PRAGMA foreign_keys = OFF has no effect in an existing transaction.
  async #assertSafeColumnRebuild(tableName: TableOrModel, options: QueryRawOptions): Promise<void> {
    const [settings] = await this.sequelize.queryRaw<{ foreign_keys: number }>(
      'PRAGMA foreign_keys',
      { ...options, type: QueryTypes.SELECT },
    );
    if (!settings?.foreign_keys) {
      return;
    }

    const parent = foldAscii(this.queryGenerator.quoteTable(tableName));
    for (const table of await this.listTables(options)) {
      // eslint-disable-next-line no-await-in-loop
      const references = await this.sequelize.queryRaw<{ table: string; on_delete: string }>(
        `PRAGMA foreign_key_list(${this.queryGenerator.quoteTable(table)})`,
        { ...options, type: QueryTypes.SELECT },
      );
      for (const reference of references) {
        if (
          foldAscii(this.queryGenerator.quoteIdentifier(reference.table)) === parent &&
          ['CASCADE', 'SET NULL', 'SET DEFAULT'].includes(reference.on_delete)
        ) {
          throw new Error(
            `Renaming a column would trigger ON DELETE ${reference.on_delete} on ${this.queryGenerator.quoteTable(table)}. Use SQLite 3.25.0 or newer.`,
          );
        }
      }
    }
  }
}

// SQLite only folds ASCII letters when comparing identifiers.
function foldAscii(identifier: string): string {
  return identifier.replaceAll(/[A-Z]/g, letter => letter.toLowerCase());
}
