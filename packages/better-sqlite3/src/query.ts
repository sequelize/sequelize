import type { SyncSqliteStatement } from '@sequelize/abstract-sqlite';
import { AbstractSyncSqliteQuery } from '@sequelize/abstract-sqlite';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import type { BetterSqlite3Connection } from './connection-manager.js';

const debug = logger.debugContext('sql:better-sqlite3');

interface BetterSqlite3Error extends Error {
  /** The name of the extended result code, see https://www.sqlite.org/rescode.html */
  code?: string;
}

export class BetterSqlite3Query extends AbstractSyncSqliteQuery {
  protected readonly _debug = debug;

  protected _prepare(sql: string): SyncSqliteStatement {
    const statement = (this.connection as BetterSqlite3Connection)
      .prepare<[Record<string, unknown>], Record<string, unknown>>(sql)
      .safeIntegers(true);

    return {
      returnsRows: statement.reader,
      all: parameters => statement.all(parameters),
      run: parameters => statement.run(parameters),
    };
  }

  protected _isBusyError(error: unknown): boolean {
    const { code } = error as BetterSqlite3Error;

    return code === 'SQLITE_BUSY' || code === 'SQLITE_BUSY_RECOVERY';
  }

  protected _getErrorCode(error: BetterSqlite3Error): string | undefined {
    // "SQLITE_CONSTRAINT_UNIQUE" is an extended code of "SQLITE_CONSTRAINT"
    return error.code?.split('_', 2).join('_');
  }
}
