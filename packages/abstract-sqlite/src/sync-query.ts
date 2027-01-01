import type { AbstractConnection } from '@sequelize/core';
import { setTimeout as delay } from 'node:timers/promises';
import type { SqliteBindParameters, SqliteQueryResponse } from './query.js';
import { AbstractSqliteQuery } from './query.js';

const BUSY_RETRY_DELAY = 10;
const BUSY_MAX_RETRIES = 100;

export interface SyncSqliteStatement {
  readonly returnsRows: boolean;
  all(parameters: Record<string, unknown>): Array<Record<string, unknown>>;
  run(parameters: Record<string, unknown>): {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  };
}

const pendingQueries = new WeakMap<AbstractConnection, Promise<unknown>>();

/**
 * Base class for SQLite drivers that execute queries synchronously.
 */
export abstract class AbstractSyncSqliteQuery extends AbstractSqliteQuery {
  /**
   * Prepares a statement that returns integers as bigints.
   *
   * @param sql
   */
  protected abstract _prepare(sql: string): SyncSqliteStatement;

  /**
   * Whether the query failed because the database is locked by another connection.
   *
   * @param error
   */
  protected abstract _isBusyError(error: unknown): boolean;

  protected async _execute(
    sql: string,
    parameters: SqliteBindParameters | undefined,
  ): Promise<SqliteQueryResponse> {
    const connection: AbstractConnection = this.connection;
    const driverParameters = toDriverParameters(parameters);

    // A query that waits for a lock must not be overtaken by later queries of the same connection
    const previousQuery = pendingQueries.get(connection);
    const query = (async () => {
      await previousQuery;

      return this.#executeWhenUnlocked(sql, driverParameters);
    })();

    pendingQueries.set(
      connection,
      query.catch(() => {}),
    );

    return query;
  }

  // The busy timeout of the driver cannot be used, because it blocks the event loop:
  // if the lock is held by another connection of this process, it would never be released.
  async #executeWhenUnlocked(
    sql: string,
    parameters: Record<string, unknown>,
  ): Promise<SqliteQueryResponse> {
    for (let attempt = 0; ; attempt++) {
      try {
        return this.#executeSync(sql, parameters);
      } catch (error) {
        if (attempt >= BUSY_MAX_RETRIES || !this._isBusyError(error)) {
          throw error;
        }

        // eslint-disable-next-line no-await-in-loop
        await delay(BUSY_RETRY_DELAY);
      }
    }
  }

  #executeSync(sql: string, parameters: Record<string, unknown>): SqliteQueryResponse {
    const statement = this._prepare(sql);

    if (statement.returnsRows) {
      const rows = statement.all(parameters).map(fromDriverRow);

      return {
        // A write with a RETURNING clause returns one row per changed row
        metaData: this.getDatabaseMethod() === 'run' ? { changes: rows.length } : {},
        rows,
      };
    }

    const { changes, lastInsertRowid } = statement.run(parameters);

    return {
      metaData: { changes: Number(changes), lastID: fromDriverInteger(lastInsertRowid) },
      rows: [],
    };
  }
}

function toDriverParameters(parameters: SqliteBindParameters = {}): Record<string, unknown> {
  const entries = Array.isArray(parameters)
    ? parameters.map((value, index) => [index + 1, value])
    : Object.entries(parameters);

  return Object.fromEntries(entries.map(([key, value]) => [key, toDriverValue(value)]));
}

function toDriverValue(value: unknown): unknown {
  if (value === undefined) {
    return null;
  }

  // The drivers bind all JS numbers as REAL, only bigints are bound as INTEGER
  if (typeof value === 'boolean' || (Number.isSafeInteger(value) && !Object.is(value, -0))) {
    return BigInt(value as boolean | number);
  }

  return value;
}

function fromDriverInteger(value: number | bigint): number | string {
  const number = Number(value);

  return Number.isSafeInteger(number) ? number : value.toString();
}

function fromDriverRow(driverRow: Record<string, unknown>): Record<string, unknown> {
  const row = { ...driverRow };
  for (const key of Object.keys(row)) {
    const value = row[key];
    if (typeof value === 'bigint') {
      row[key] = fromDriverInteger(value);
    } else if (value instanceof Uint8Array && !Buffer.isBuffer(value)) {
      row[key] = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    }
  }

  return row;
}
