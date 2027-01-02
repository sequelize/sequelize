import type { IndexDescription, QueryRawOptions, Sequelize, TableOrModel } from '@sequelize/core';
import { ForeignKeyConstraintError, QueryTypes, TransactionNestMode } from '@sequelize/core';
import { AbstractQueryInterfaceInternal } from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/query-interface-internal.js';
import { withSqliteForeignKeysOff } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/sql.js';
import type { AbstractSqliteDialect } from './dialect.js';
import type { SqliteQueryGenerator } from './query-generator.js';
import type { SqliteQueryInterface } from './query-interface.js';
import type { SqliteColumnsDescription } from './query-interface.types.js';

export function isPartialIndex(index: IndexDescription): boolean {
  return 'partial' in index && Boolean(index.partial);
}

export class SqliteQueryInterfaceInternal extends AbstractQueryInterfaceInternal {
  constructor(readonly dialect: AbstractSqliteDialect) {
    super(dialect);
  }

  get #sequelize(): Sequelize {
    return this.dialect.sequelize;
  }

  get #queryGenerator(): SqliteQueryGenerator {
    return this.dialect.queryGenerator;
  }

  get #queryInterface(): SqliteQueryInterface {
    return this.dialect.queryInterface;
  }

  async hasUniqueKey(
    tableName: TableOrModel,
    columnName: string,
    options?: QueryRawOptions,
  ): Promise<boolean> {
    const indexes = await this.#queryInterface.showIndex(tableName, options);

    return indexes.some(
      index =>
        index.unique &&
        !isPartialIndex(index) &&
        index.fields.length === 1 &&
        index.fields[0].attribute === columnName,
    );
  }

  /**
   * Returns the SQL of the partial indexes of a table by index name,
   * as addIndex cannot recreate their WHERE clause.
   *
   * @param tableName
   * @param options
   */
  async getPartialIndexSql(
    tableName: TableOrModel,
    options?: QueryRawOptions,
  ): Promise<Map<string, string>> {
    const indexes = await this.#queryInterface.showIndex(tableName, options);

    return new Map(
      await Promise.all(
        indexes.filter(isPartialIndex).map(async (index): Promise<[string, string]> => {
          const [{ sql }] = await this.#sequelize.queryRaw<{ sql: string }>(
            `SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ${this.#queryGenerator.escape(index.name)}`,
            { ...options, type: QueryTypes.SELECT },
          );

          return [index.name, sql];
        }),
      ),
    );
  }

  /**
   * Replaces a table with a changed copy of it.
   * Call this in a transaction or savepoint that is rolled back if it throws.
   *
   * @param tableName
   * @param queries The queries of _replaceTableQuery or _replaceColumnQuery, which start with creating and filling the copy
   * @param options
   */
  async replaceTable(
    tableName: TableOrModel,
    queries: string[],
    options: QueryRawOptions,
  ): Promise<void> {
    await this.executeQueriesSequentially(queries.slice(0, 2), options);

    const foreignKeys = await this.#sequelize.queryRaw<{ name: string; condition: string }>(
      this.#queryGenerator._onDeleteActionsQuery(tableName),
      { ...options, type: QueryTypes.SELECT },
    );
    const quotedTableName = this.#queryGenerator.quoteTable(tableName);
    const affectedTables = new Set<string>();
    for (const { name, condition } of foreignKeys) {
      // eslint-disable-next-line no-await-in-loop
      const affectedRows = await this.#sequelize.queryRaw(
        `SELECT 1 FROM main.${this.#queryGenerator.quoteIdentifier(name)} AS child JOIN ${quotedTableName} AS parent ON ${condition} LIMIT 1`,
        { ...options, type: QueryTypes.SELECT },
      );
      if (affectedRows.length > 0) {
        // The copy references the table if the table references itself
        affectedTables.add(name.replace(/_[\da-f]{16}$/, ''));
      }
    }

    if (affectedTables.size > 0) {
      throw new Error(
        `Cannot rebuild table ${quotedTableName} in a transaction while foreign keys are on, as SQLite would delete or change the rows that reference it in: ${[...affectedTables].join(', ')}. Turn foreign keys off before the transaction starts, with PRAGMA foreign_keys = OFF.`,
      );
    }

    await this.executeQueriesSequentially(queries.slice(2), options);
  }

  /**
   * Alters a table in sqlite.
   * Workaround for sqlite's limited alter table support.
   *
   * @param tableName
   * @param columns
   * @param options
   */
  async alterTableInternal(
    tableName: TableOrModel,
    columns: SqliteColumnsDescription,
    options?: QueryRawOptions,
  ): Promise<void> {
    const table = this.#queryGenerator.extractTableDetails(tableName);

    await withSqliteForeignKeysOff(this.#sequelize, options, async () => {
      await this.#sequelize.transaction(
        {
          nestMode: TransactionNestMode.savepoint,
          transaction: options?.transaction,
        },
        async transaction => {
          const indexes = await this.#queryInterface.showIndex(tableName, {
            ...options,
            transaction,
          });

          const partialIndexSql = await this.getPartialIndexSql(tableName, {
            ...options,
            transaction,
          });

          for (const index of indexes) {
            // This index is reserved by SQLite, we can't add it through addIndex and must use "UNIQUE" on the column definition instead.
            if (!index.name.startsWith('sqlite_autoindex_')) {
              continue;
            }

            if (!index.unique) {
              continue;
            }

            for (const field of index.fields) {
              if (columns[field.attribute]) {
                columns[field.attribute].unique = true;
              }
            }
          }

          const sql = this.#queryGenerator._replaceTableQuery(tableName, columns);
          await this.replaceTable(tableName, sql, { ...options, transaction, raw: true });

          // Run a foreign keys integrity check
          const foreignKeyCheckResult = await this.#sequelize.queryRaw(
            this.#queryGenerator.foreignKeyCheckQuery(tableName),
            {
              ...options,
              transaction,
              type: QueryTypes.SELECT,
            },
          );

          if (foreignKeyCheckResult.length > 0) {
            // There are foreign key violations, exit
            throw new ForeignKeyConstraintError({
              message: `Foreign key violations detected: ${JSON.stringify(foreignKeyCheckResult, null, 2)}`,
              table: table.tableName,
            });
          }

          await Promise.all(
            indexes.map(async index => {
              // This index is reserved by SQLite, we can't add it through addIndex and must use "UNIQUE" on the column definition instead.
              if (index.name.startsWith('sqlite_autoindex_')) {
                return;
              }

              const indexSql = partialIndexSql.get(index.name);
              if (indexSql) {
                return this.#sequelize.queryRaw(indexSql, { ...options, transaction, raw: true });
              }

              return this.#sequelize.queryInterface.addIndex(tableName, {
                ...index,
                type: undefined,
                transaction,
                fields: index.fields.map(field => field.attribute),
              });
            }),
          );
        },
      );
    });
  }
}
