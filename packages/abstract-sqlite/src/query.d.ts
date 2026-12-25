import { AbstractQuery } from '@sequelize/core';

export interface SqliteQueryMetadata {
  /** The rowid of the last inserted row, if the query does not return rows. A string if it is not a safe integer. */
  lastID?: number | string;
  /** The number of rows changed by the query */
  changes?: number;
}

export interface SqliteQueryResponse {
  metaData: SqliteQueryMetadata;
  rows: Array<Record<string, unknown>>;
}

export type SqliteBindParameters = unknown[] | Record<string, unknown>;

export abstract class AbstractSqliteQuery extends AbstractQuery {
  protected abstract readonly _debug: (message: string) => void;

  protected abstract _execute(
    sql: string,
    parameters: SqliteBindParameters | undefined,
  ): Promise<SqliteQueryResponse>;

  /**
   * Returns the name of the SQLite result code of a driver error, such as "SQLITE_CONSTRAINT".
   *
   * @param err
   */
  protected _getErrorCode(err: Error): string | undefined;

  protected getDatabaseMethod(): 'all' | 'run';
}
