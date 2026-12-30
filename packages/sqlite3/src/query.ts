import type { SqliteBindParameters, SqliteQueryResponse } from '@sequelize/abstract-sqlite';
import { AbstractSqliteQuery } from '@sequelize/abstract-sqlite';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import type { RunResult } from 'sqlite3';
import type { SqliteConnection } from './connection-manager.js';

const debug = logger.debugContext('sql:sqlite3');

// sqlite3 currently ignores bigint values, so we have to translate to string for now
// There's a WIP here: https://github.com/TryGhost/node-sqlite3/pull/1501
function stringifyIfBigint(value: unknown): unknown {
  if (typeof value === 'bigint') {
    return value.toString();
  }

  return value;
}

export class SqliteQuery extends AbstractSqliteQuery {
  protected readonly _debug = debug;

  protected async _execute(
    sql: string,
    parameters: SqliteBindParameters = [],
  ): Promise<SqliteQueryResponse> {
    const connection = this.connection as SqliteConnection;
    const method = this.getDatabaseMethod();

    const driverParameters = Array.isArray(parameters)
      ? parameters.map(stringifyIfBigint)
      : Object.fromEntries(
          Object.entries(parameters).map(([key, value]) => [`$${key}`, stringifyIfBigint(value)]),
        );

    return new Promise((resolve, reject) => {
      connection.serialize(() => {
        connection[method](
          sql,
          driverParameters,
          function callback(this: RunResult, err: Error | null, rows?: any) {
            if (err) {
              reject(err);

              return;
            }

            resolve({ metaData: this, rows });
          },
        );
      });
    });
  }
}
