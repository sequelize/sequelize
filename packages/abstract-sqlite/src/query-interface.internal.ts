import type { IndexDescription, QueryRawOptions, Sequelize, TableOrModel } from '@sequelize/core';
import { ForeignKeyConstraintError, QueryTypes } from '@sequelize/core';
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
   * Alters a table in sqlite.
   * Workaround for sqlite's limited alter table support.
   *
   * @param tableName
   * @param columns
   * @param options
   * @param createTableSql The SQL to create the new table with. Generated from "columns" by default.
   */
  async alterTableInternal(
    tableName: TableOrModel,
    columns: SqliteColumnsDescription,
    options?: QueryRawOptions,
    createTableSql?: string,
  ): Promise<void> {
    if (
      !options?.connection &&
      !options?.transaction &&
      (options?.transaction === null || !this.#sequelize.getCurrentClsTransaction())
    ) {
      // "PRAGMA foreign_keys" only applies to the connection that runs it
      return this.#sequelize.withConnection(async connection =>
        this.alterTableInternal(tableName, columns, { ...options, connection }, createTableSql),
      );
    }

    const table = this.#queryGenerator.extractTableDetails(tableName);

    await withSqliteForeignKeysOff(this.#sequelize, options, async () => {
      await this.#withSavepoint(options, async () => {
        // Deletes nothing, but takes the write lock, so the indexes cannot change after they are read
        await this.#sequelize.queryRaw(
          `DELETE FROM ${this.#queryGenerator.quoteTable(tableName)} WHERE 0`,
          { ...options, raw: true },
        );

        const indexes = await this.#queryInterface.showIndex(tableName, options);
        const partialIndexSql = await this.getPartialIndexSql(tableName, options);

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

        const sql = this.#queryGenerator._replaceTableQuery(tableName, columns, createTableSql);
        await this.executeQueriesSequentially(sql, { ...options, raw: true });

        if (this.dialect.options.foreignKeys !== false) {
          // Run a foreign keys integrity check
          const foreignKeyCheckResult = await this.#sequelize.queryRaw(
            this.#queryGenerator.foreignKeyCheckQuery(tableName),
            {
              ...options,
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
        }

        await Promise.all(
          indexes.map(async index => {
            // This index is reserved by SQLite, we can't add it through addIndex and must use "UNIQUE" on the column definition instead.
            if (index.name.startsWith('sqlite_autoindex_')) {
              return;
            }

            const indexSql = partialIndexSql.get(index.name);
            if (indexSql) {
              return this.#sequelize.queryRaw(indexSql, { ...options, raw: true });
            }

            return this.#sequelize.queryInterface.addIndex(tableName, {
              ...index,
              type: undefined,
              connection: options?.connection,
              transaction: options?.transaction,
              fields: index.fields.map(field => field.attribute),
            });
          }),
        );
      });
    });
  }

  async #withSavepoint(
    options: QueryRawOptions | undefined,
    callback: () => Promise<void>,
  ): Promise<void> {
    const savepoint = this.#queryGenerator.quoteIdentifier('sequelize_alter_table');
    const rawQueryOptions = { ...options, raw: true };

    await this.#sequelize.queryRaw(`SAVEPOINT ${savepoint}`, rawQueryOptions);
    try {
      await callback();
      await this.#sequelize.queryRaw(`RELEASE ${savepoint}`, rawQueryOptions);
    } catch (error) {
      try {
        await this.#sequelize.queryRaw(`ROLLBACK TO ${savepoint}`, rawQueryOptions);
        await this.#sequelize.queryRaw(`RELEASE ${savepoint}`, rawQueryOptions);
      } catch {
        // Only the outermost savepoint can fail to be released, so this does not roll back a transaction of the user
        await this.#sequelize.queryRaw('ROLLBACK', rawQueryOptions);
      }

      throw error;
    }
  }
}
