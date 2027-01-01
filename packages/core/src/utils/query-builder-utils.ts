import { isPlainObject } from '@sequelize/utils';
import type { AbstractDialect } from '../abstract-dialect/dialect.js';
import * as DataTypes from '../data-types.js';
import { DialectAwareFn } from '../expression-builders/dialect-aware-fn.js';
import { getComplexSize } from './where.js';

/**
 * Determine if the default value provided exists and can be described
 * in a db schema using the DEFAULT directive.
 *
 * @param value Any default value.
 * @param dialect
 * @private
 */
export function defaultValueSchemable(value: unknown, dialect: AbstractDialect): boolean {
  if (value === undefined) {
    return false;
  }

  if (value instanceof DialectAwareFn) {
    return value.supportsDialect(dialect);
  }

  // TODO this will be schemable when all supported db
  //  have been normalized for this case
  if (value instanceof DataTypes.NOW) {
    return false;
  }

  if (value instanceof DataTypes.UUIDV1 || value instanceof DataTypes.UUIDV4) {
    return false;
  }

  return typeof value !== 'function';
}

/**
 * Returns true if a where clause is empty, even with Symbols
 *
 * @param obj
 */
export function isWhereEmpty(obj: object): boolean {
  return (Array.isArray(obj) || isPlainObject(obj)) && getComplexSize(obj) === 0;
}
