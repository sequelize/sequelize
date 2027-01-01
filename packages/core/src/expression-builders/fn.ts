import { isPlainObject } from '@sequelize/utils';
import { Op } from '../operators.js';
import type { Expression } from '../sequelize.js';
import { BaseSqlExpression, SQL_IDENTIFIER } from './base-sql-expression.js';
import { where } from './where.js';

/**
 * Do not use me directly. Use {@link @sequelize/core!sql.fn}
 */
export class Fn extends BaseSqlExpression {
  declare protected readonly [SQL_IDENTIFIER]: 'fn';

  readonly fn: string;
  readonly args: readonly Expression[];

  constructor(fnName: string, args: Fn['args']) {
    super();
    this.fn = fnName;
    this.args = args;
  }
}

/**
 * Creates an object representing a database function. This can be used in search queries, both in where and order parts, and as default values in column definitions.
 * If you want to refer to columns in your function, you should use {@link @sequelize/core!sql.attribute} (recommended), {@link @sequelize/core!sql.identifier}, or {@link @sequelize/core!sql.col} (discouraged)
 * otherwise the value will be interpreted as a string.
 *
 * ℹ️ This method is usually verbose and we recommend using the {@link @sequelize/core!sql} template string tag instead.
 *
 * @param fnName The SQL function you want to call. Do not use user input, as it could call any function of the database.
 * @param args All further arguments will be passed as arguments to the function
 *
 * @example Convert a user's username to upper case
 * ```ts #fn
 * await user.update({
 *   username: sql.fn('upper', sql.col('username')),
 * });
 * ```
 */
export function fn(fnName: string, ...args: Fn['args']): Fn {
  for (let i = 0; i < args.length; i++) {
    // Users should wrap this parameter with `where` themselves, but we do it to ensure backwards compatibility
    // with https://github.com/sequelize/sequelize/issues/6666
    // @ts-expect-error -- backwards compatibility hack
    if (isPlainObject(args[i]) && !(Op.col in args[i])) {
      // @ts-expect-error -- backwards compatibility hack
      args[i] = where(args[i]);
    }
  }

  return new Fn(fnName, args);
}
