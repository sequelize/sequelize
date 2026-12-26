import { isPlainObject, isString } from '@sequelize/utils';
import NodeUtil from 'node:util';
import { v1 as uuidv1, v4 as uuidv4 } from 'uuid';
import * as DataTypes from '../abstract-dialect/data-types.js';
import { DialectAwareFn } from '../expression-builders/dialect-aware-fn.js';
import { noDataTypesUuid } from './deprecations.js';

export function toDefaultValue(value: unknown): unknown {
  if (value instanceof DialectAwareFn) {
    if (value.supportsJavaScript()) {
      return value.applyForJavaScript();
    }

    return undefined;
  }

  if (typeof value === 'function') {
    const tmp = value();
    if (tmp instanceof DataTypes.AbstractDataType) {
      return tmp.toSql();
    }

    return tmp;
  }

  if (value instanceof DataTypes.UUIDV1) {
    noDataTypesUuid();

    return uuidv1();
  }

  if (value instanceof DataTypes.UUIDV4) {
    noDataTypesUuid();

    return uuidv4();
  }

  if (value instanceof DataTypes.NOW) {
    return new Date();
  }

  if (Array.isArray(value)) {
    return [...value];
  }

  if (isPlainObject(value)) {
    return { ...(value as object) };
  }

  return value;
}

export function quoteIdentifier(identifier: string, leftTick: string, rightTick: string): string {
  if (!isString(identifier)) {
    throw new Error(
      `quoteIdentifier received a non-string identifier: ${NodeUtil.inspect(identifier)}`,
    );
  }

  // This runs for every identifier of every query, so it does not build a RegExp per call.
  // Most identifiers contain no tick at all, in which case nothing needs escaping.
  // split + join instead of a replacement string: a tick such as "$" must not be read as a "$$" pattern.
  if (leftTick === rightTick) {
    if (!identifier.includes(leftTick)) {
      return leftTick + identifier + rightTick;
    }

    return leftTick + identifier.split(leftTick).join(leftTick + leftTick) + rightTick;
  }

  if (!identifier.includes(leftTick) && !identifier.includes(rightTick)) {
    return leftTick + identifier + rightTick;
  }

  return (
    leftTick +
    identifier
      .split(leftTick)
      .join(leftTick + leftTick)
      .split(rightTick)
      .join(rightTick + rightTick) +
    rightTick
  );
}
