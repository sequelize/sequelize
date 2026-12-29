import type { SyncSqliteStatement } from '@sequelize/abstract-sqlite';
import { AbstractSyncSqliteQuery } from '@sequelize/abstract-sqlite';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import type { SQLInputValue } from 'node:sqlite';
import type { NodeSqliteConnection } from './connection-manager.js';

const debug = logger.debugContext('sql:node-sqlite');

const SQLITE_BUSY = 5;
const SQLITE_BUSY_RECOVERY = 261;
const SQLITE_CONSTRAINT = 19;

const RESULT_CODE_NAMES = new Map([
  [SQLITE_BUSY, 'SQLITE_BUSY'],
  [SQLITE_CONSTRAINT, 'SQLITE_CONSTRAINT'],
]);

interface NodeSqliteError extends Error {
  /** The extended result code, see https://www.sqlite.org/rescode.html */
  errcode?: number;
}

export class NodeSqliteQuery extends AbstractSyncSqliteQuery {
  protected readonly _debug = debug;

  protected _prepare(sql: string): SyncSqliteStatement {
    const statement = (this.connection as NodeSqliteConnection).prepare(sql);
    statement.setReadBigInts(true);

    return {
      returnsRows: statement.columns().length > 0,
      all: parameters => statement.all(parameters as Record<string, SQLInputValue>),
      run: parameters => statement.run(parameters as Record<string, SQLInputValue>),
    };
  }

  protected _isBusyError(error: unknown): boolean {
    const { errcode } = error as NodeSqliteError;

    return errcode === SQLITE_BUSY || errcode === SQLITE_BUSY_RECOVERY;
  }

  protected _getErrorCode(error: NodeSqliteError): string | undefined {
    // The primary result code is stored in the least significant 8 bits
    return error.errcode === undefined ? undefined : RESULT_CODE_NAMES.get(error.errcode & 0xff);
  }
}
