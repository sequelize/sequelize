import type {
  AddConstraintOptions,
  AttributeOptions,
  ConstraintDescription,
  ConstraintType,
  DataType,
  DescribeTableOptions,
  NormalizedAttributeReferencesOptions,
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
  UnknownConstraintError,
} from '@sequelize/core';
import { isErrorWithStringCode } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/check.js';
import {
  noSchemaDelimiterParameter,
  noSchemaParameter,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/deprecations.js';
import { withSqliteForeignKeysOff } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/sql.js';
import type { AbstractSqliteDialect } from './dialect.js';
import { isPartialIndex, SqliteQueryInterfaceInternal } from './query-interface.internal.js';
import type {
  SqliteColumnDescription,
  SqliteColumnsDescription,
  SqliteForeignKey,
} from './query-interface.types.js';

export class SqliteQueryInterface<
  Dialect extends AbstractSqliteDialect = AbstractSqliteDialect,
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

      // This throws if the SQL of the table cannot be parsed, as recreating the table could lose its other constraints
      await this.showConstraints(tableName, options);

      // Sqlite requires the foreign keys added to the column definitions
      // when describing a table as this is required in the replaceTableQuery
      const foreignKeys = await this.#getForeignKeys(tableName, options);
      // SQLite lists the foreign key that was declared last first
      for (const foreignKey of foreignKeys.toReversed()) {
        // Generated columns are not part of the description, and a reference needs a target column
        if (!Object.hasOwn(data, foreignKey.from) || !foreignKey.to) {
          continue;
        }

        // Add constraints to column definition
        const column = data[foreignKey.from];
        const { on_update: onUpdate, on_delete: onDelete } = foreignKey;
        // An action also applies if another foreign key with the same target has no action
        const sameForeignKey = hasSameTarget(foreignKey, column) ? column : undefined;
        Object.assign(column, {
          references: {
            table: foreignKey.table,
            key: foreignKey.to,
          },
          onUpdate: onUpdate === 'NO ACTION' ? (sameForeignKey?.onUpdate ?? '') : onUpdate,
          onDelete: onDelete === 'NO ACTION' ? (sameForeignKey?.onDelete ?? '') : onDelete,
        });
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

  /**
   * Returns the column that a foreign key references if it does not name one.
   *
   * @param foreignKey
   * @param options
   */
  async #getPrimaryKey(
    foreignKey: SqliteForeignKey,
    options?: QueryRawOptions,
  ): Promise<string | null> {
    const columns = await this.sequelize.queryRaw<{ name: string; pk: number }>(
      // This is the full name from the database, so it must not get the default schema
      `PRAGMA TABLE_INFO(${this.queryGenerator.quoteIdentifier(foreignKey.table)})`,
      { ...options, raw: true, type: QueryTypes.SELECT },
    );

    // "pk" is the position of the column in the primary key, starting at 1
    return columns.find(column => column.pk === foreignKey.seq + 1)?.name ?? null;
  }

  /**
   * Describes a table that will be recreated from its description.
   * Throws if that would lose a foreign key, as a description has one foreign key per column, and no generated columns.
   *
   * @param tableName
   * @param options
   * @param removedColumn A column that will not be recreated
   */
  async #describeTableToRecreate(
    tableName: TableOrModel,
    options?: QueryRawOptions,
    removedColumn?: string,
  ): Promise<SqliteColumnsDescription> {
    const columns = await this.describeTable(tableName, options);
    const foreignKeys = await this.#getForeignKeys(tableName, options);
    const lostForeignKey = foreignKeys.find(
      foreignKey =>
        foreignKey.seq > 0 ||
        (foreignKey.from !== removedColumn && !isDescribed(foreignKey, columns[foreignKey.from])),
    );
    if (lostForeignKey) {
      const table = this.queryGenerator.extractTableDetails(tableName);
      throw new Error(
        `Table ${table.tableName} cannot be recreated without losing a foreign key of column ${lostForeignKey.from}. Composite foreign keys, foreign keys of generated columns, different foreign keys of one column and foreign keys without a known target column are not supported.`,
      );
    }

    return columns;
  }

  async #getForeignKeys(
    tableName: TableOrModel,
    options?: QueryRawOptions,
  ): Promise<SqliteForeignKey[]> {
    const foreignKeys = await this.sequelize.queryRaw<SqliteForeignKey>(
      this.queryGenerator.foreignKeyListQuery(tableName),
      { ...options, raw: true, type: QueryTypes.SELECT },
    );

    for (const foreignKey of foreignKeys) {
      if (foreignKey.to === null) {
        // eslint-disable-next-line no-await-in-loop
        foreignKey.to = await this.#getPrimaryKey(foreignKey, options);
      }
    }

    return foreignKeys;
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
    createTableSql = normalizeIdentifierQuotes(createTableSql).replace(
      /\);?$/,
      () => `, ${constraintSnippet})`,
    );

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
      normalizeIdentifierQuotes(createTableSql).replace(constraintSnippet, ''),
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
    const match = /CREATE TABLE (?:`|'|")(\S+)(?:`|'|") \((.+)\)/.exec(createTableSql);
    const data: ConstraintDescription[] = [];

    if (match) {
      const [, constraintTableName, attributeSQL] = match;
      const keys = [];
      const attributes = [];
      const constraints = [];
      const sqlAttributes = splitDefinitions(attributeSQL).map(attr =>
        normalizeColumnQuotes(attr.trim()),
      );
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
        const [, rawColumnName, type] =
          attribute.match(/^(?:\/\*.*?\*\/\s*)*(`(?:[^`]|``)*`) (.+)/) || [];
        if (!type) {
          continue;
        }

        const keywords = maskQuotedSql(type);
        if (/\bPRIMARY KEY\b/.test(keywords)) {
          data.push({
            constraintSchema: '',
            constraintName: 'PRIMARY',
            constraintType: 'PRIMARY KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: parseColumnNames(rawColumnName),
          });
        } else if (/\bREFERENCES\b/.test(keywords)) {
          const deleteAction = keywords.match(/ON DELETE (\w+(?: (?!ON UPDATE)\w+)?)/);
          const updateAction = keywords.match(/ON UPDATE (\w+(?: (?!ON DELETE)\w+)?)/);
          const [, referencedTableName, rawReferencedColumnNames] =
            type
              .slice(keywords.search(/\bREFERENCES\b/))
              .match(/^REFERENCES `(\S+)` \((`(?:[^`]|``)*`)\)/) || [];

          data.push({
            constraintSchema: '',
            constraintName: 'FOREIGN',
            constraintType: 'FOREIGN KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: parseColumnNames(rawColumnName),
            referencedTableSchema: '',
            referencedTableName: referencedTableName ?? '',
            referencedColumnNames: parseColumnNames(rawReferencedColumnNames ?? ''),
            deleteAction: deleteAction?.at(1) ?? '',
            updateAction: updateAction?.at(1) ?? '',
          });
        } else if (/\bUNIQUE\b/.test(keywords)) {
          data.push({
            constraintSchema: '',
            constraintName: 'UNIQUE',
            constraintType: 'UNIQUE',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: parseColumnNames(rawColumnName),
          });
        } else if (/\bCHECK\b/.test(keywords)) {
          const definition = type.slice(keywords.search(/\bCHECK\b/)).match(/^CHECK (.+)/);

          data.push({
            constraintSchema: '',
            constraintName: 'CHECK',
            constraintType: 'CHECK',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: parseColumnNames(rawColumnName),
            definition: definition ? (definition[1] ?? '') : '',
          });
        }
      }

      for (const constraint of constraints) {
        const [, constraintName, constraintType, definition] =
          constraint.match(/CONSTRAINT (?:`|'|")(\S+)(?:`|'|") (\w+(?: \w+)?) (.+)/) || [];
        const keywords = maskQuotedSql(constraint);
        if (/\bPRIMARY KEY\b/.test(keywords)) {
          data.push({
            constraintSchema: '',
            constraintName,
            constraintType: 'PRIMARY KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: parseColumnNames(definition),
          });
        } else if (/\bREFERENCES\b/.test(keywords)) {
          const deleteAction = keywords.match(/ON DELETE (\w+(?: (?!ON UPDATE)\w+)?)/);
          const updateAction = keywords.match(/ON UPDATE (\w+(?: (?!ON DELETE)\w+)?)/);
          const [, rawColumnNames, referencedTableName, rawReferencedColumnNames] =
            definition.match(new RegExp(`${COLUMN_LIST} REFERENCES \`(\\S+)\` ${COLUMN_LIST}`)) ||
            [];

          data.push({
            constraintSchema: '',
            constraintName,
            constraintType: 'FOREIGN KEY',
            tableSchema: '',
            tableName: constraintTableName,
            columnNames: parseColumnNames(rawColumnNames),
            referencedTableSchema: '',
            referencedTableName: referencedTableName ?? '',
            referencedColumnNames: parseColumnNames(rawReferencedColumnNames),
            deleteAction: deleteAction?.at(1) ?? '',
            updateAction: updateAction?.at(1) ?? '',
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
        const [, constraintType, rawColumnNames] =
          key.match(new RegExp(`(\\w+(?: \\w+)?)\\s?${COLUMN_LIST}`)) || [];
        const columnNames = parseColumnNames(rawColumnNames);
        const keywords = maskQuotedSql(key);

        if (constraintType === 'PRIMARY KEY') {
          data.push({
            constraintSchema: '',
            constraintName: 'PRIMARY',
            constraintType,
            tableSchema: '',
            tableName: constraintTableName,
            columnNames,
          });
        } else if (constraintType === 'FOREIGN KEY') {
          const deleteAction = keywords.match(/ON DELETE (\w+(?: (?!ON UPDATE)\w+)?)/);
          const updateAction = keywords.match(/ON UPDATE (\w+(?: (?!ON DELETE)\w+)?)/);
          const [, referencedTableName, rawReferencedColumnNames] =
            key
              .slice(keywords.search(/\bREFERENCES\b/))
              .match(new RegExp(`^REFERENCES \`(\\S+)\` ${COLUMN_LIST}`)) || [];

          data.push({
            constraintSchema: '',
            constraintName: 'FOREIGN',
            constraintType,
            tableSchema: '',
            tableName: constraintTableName,
            columnNames,
            referencedTableSchema: '',
            referencedTableName,
            referencedColumnNames: parseColumnNames(rawReferencedColumnNames),
            deleteAction: deleteAction?.at(1) ?? '',
            updateAction: updateAction?.at(1) ?? '',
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
    const fields = await this.#describeTableToRecreate(tableName, options, removeColumn);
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
    const columns = await this.#describeTableToRecreate(tableName, options);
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
    const column = columns[columnName];
    if (attribute.references) {
      // Like the query generator, this only supports references with a table, and uses "id" if there is no key
      const { table, key } = attribute.references as NormalizedAttributeReferencesOptions;
      const references = {
        table: this.queryGenerator._getFullTableName(table),
        key: key || 'id',
      };

      if (!hasSameTarget({ table: references.table, to: references.key }, column)) {
        // The actions belong to the old foreign key
        column.onUpdate = '';
        column.onDelete = '';
      }

      attribute.references = references;
    }

    Object.assign(column, attribute, addUniqueKey && { unique: true });

    await this.#internalQueryInterface.alterTableInternal(tableName, columns, options);
  }
}

/**
 * Strings, comments and quoted identifiers. The group is the content of a double-quoted identifier.
 */
const QUOTED_SQL = /'(?:[^']|'')*'|`(?:[^`]|``)*`|\[[^\]]*\]|--.*|\/\*[^]*?\*\/|"((?:[^"]|"")*)"/g;

const COLUMN = '(?:`(?:[^`]|``)*`(?!`)|[^\\s,`])+';
const COLUMN_LIST = `\\((${COLUMN}(?:,\\s?${COLUMN})*)\\)`;

/**
 * Splits the SQL between the parentheses of CREATE TABLE into the definitions of its columns and constraints.
 *
 * @param sql
 */
function splitDefinitions(sql: string): string[] {
  const definitions = [''];
  let depth = 0;

  for (const [token] of sql.matchAll(new RegExp(`${QUOTED_SQL.source}|[^]`, 'g'))) {
    if (token === ',' && depth === 0) {
      definitions.push('');
      continue;
    }

    if (token === '(') {
      depth++;
    } else if (token === ')') {
      depth--;
    }

    definitions[definitions.length - 1] += token;
  }

  return definitions;
}

/**
 * Replaces the double quotes around identifiers with backticks. Strings, comments and other identifiers are left as they are.
 * SQLite uses double quotes for the names it changes in the SQL of a table when a column or table is renamed.
 *
 * @param sql
 */
function normalizeIdentifierQuotes(sql: string): string {
  return sql.replaceAll(QUOTED_SQL, (match, identifier?: string) => {
    if (identifier === undefined) {
      return match;
    }

    return `\`${identifier.replaceAll('""', '"').replaceAll('`', '``')}\``;
  });
}

/**
 * Replaces the double quotes around the columns in a part of the SQL of a table.
 * Foreign keys are only changed if they come from Sequelize, and the name of the referenced table is left as it is.
 *
 * @param sql
 */
function normalizeColumnQuotes(sql: string): string {
  const referencesIndex = maskQuotedSql(sql).search(/\bREFERENCES\b/);
  if (referencesIndex === -1) {
    return normalizeIdentifierQuotes(sql);
  }

  if (!sql.includes('`')) {
    return sql;
  }

  const end = sql.startsWith('REFERENCES "', referencesIndex) ? referencesIndex : sql.length;

  return normalizeIdentifierQuotes(sql.slice(0, end)) + sql.slice(end);
}

/**
 * Replaces strings, comments and quoted identifiers with spaces, so that only keywords and names without quotes are left.
 *
 * @param sql
 */
function maskQuotedSql(sql: string): string {
  return sql.replaceAll(QUOTED_SQL, match => ' '.repeat(match.length));
}

/**
 * Returns the names in a list of columns that are quoted with backticks.
 *
 * @param columnNames
 */
function parseColumnNames(columnNames: string): string[] {
  return [...columnNames.matchAll(/`((?:[^`]|``)*)`/g)].map(([, name]) =>
    name.replaceAll('``', '`'),
  );
}

/**
 * Checks whether a table that is recreated from the description of its columns still has the foreign key.
 *
 * @param foreignKey
 * @param column
 */
function isDescribed(foreignKey: SqliteForeignKey, column?: SqliteColumnDescription): boolean {
  return (
    hasSameTarget(foreignKey, column) &&
    ['NO ACTION', column?.onUpdate].includes(foreignKey.on_update) &&
    ['NO ACTION', column?.onDelete].includes(foreignKey.on_delete)
  );
}

function hasSameTarget(
  { table, to }: Pick<SqliteForeignKey, 'table' | 'to'>,
  column?: SqliteColumnDescription,
): boolean {
  return (
    column?.references !== undefined &&
    to !== null &&
    isSameIdentifier(table, column.references.table) &&
    isSameIdentifier(to, column.references.key)
  );
}

/**
 * SQLite ignores the case of the ASCII letters in identifiers.
 *
 * @param a
 * @param b
 */
function isSameIdentifier(a: string, b: string): boolean {
  const [first, second] = [a, b].map(name =>
    name.replaceAll(/[A-Z]/g, letter => letter.toLowerCase()),
  );

  return first === second;
}
