import { isPlainObject } from '@sequelize/utils';
import { PojoWhere } from '../abstract-dialect/where-sql-builder.js';
import { AssociationPath } from '../expression-builders/association-path.js';
import { Cast } from '../expression-builders/cast.js';
import { Col } from '../expression-builders/col.js';
import { DialectAwareFn } from '../expression-builders/dialect-aware-fn.js';
import { Fn } from '../expression-builders/fn.js';
import { JsonPath } from '../expression-builders/json-path.js';
import { List } from '../expression-builders/list.js';
import { Literal } from '../expression-builders/literal.js';
import { Where } from '../expression-builders/where.js';
import { Op } from '../operators.js';
import type { Expression } from '../sequelize.js';

/**
 * Receives the path of a table alias (e.g. `['posts', 'venue']` for `posts->venue`)
 * and returns the path it should be replaced with, or `undefined` to keep it.
 */
export type RenameTablePath = (path: string[]) => string[] | undefined;

interface IncludeWithReferences {
  attributes?: unknown;
  include?: IncludeWithReferences[];
  on?: unknown;
  separate?: boolean;
  through?: IncludeWithReferences;
  where?: unknown;
}

/**
 * Renames the tables referenced by a condition or expression, e.g. in `col('posts.city')`,
 * `{ [Op.col]: 'posts.city' }` or `{ '$posts.city$': 'Utrecht' }`.
 *
 * Raw SQL and `sql.identifier()` are not parsed. References are left as written in a literal that
 * contains `SELECT`, because a subquery can name its own tables.
 *
 * `$a.b$` keys are only renamed where they are part of a condition. Deeper down they are data, such as
 * the keys of a JSON value.
 *
 * The value is not mutated: the parts that change are copied.
 *
 * @param value The condition or expression
 * @param rename Returns the new path of a table
 * @param options
 * @param options.columnsOnly Only rename `col()` and `Op.col`
 * @param options.isCondition Whether the string keys of `value` can be attributes
 */
export function renameTableReferences(
  value: unknown,
  rename: RenameTablePath,
  { columnsOnly = false, isCondition = true } = {},
): unknown {
  const visit = (item: unknown, itemIsCondition = false): unknown =>
    renameTableReferences(item, rename, { columnsOnly, isCondition: itemIsCondition });

  if (value instanceof Col) {
    const name = value.identifiers.join('.');
    const renamed = renameColumnTable(name, rename);

    return renamed === name ? value : new Col(renamed);
  }

  if (columnsOnly && !(value instanceof Where || Array.isArray(value) || isPlainObject(value))) {
    return value;
  }

  if (value instanceof AssociationPath) {
    const path = rename(splitTablePath(value.associationPath.join('->')));

    return path ? new AssociationPath(path, value.attributeName) : value;
  }

  if (value instanceof Where) {
    const condition = value.where;
    if (condition instanceof PojoWhere) {
      const leftOperand = visit(condition.leftOperand);
      const whereValue = visit(condition.whereValue) as PojoWhere['whereValue'];

      return leftOperand === condition.leftOperand && whereValue === condition.whereValue
        ? value
        : new Where(leftOperand, whereValue);
    }

    const renamed = visit(condition, true) as typeof condition;

    return renamed === condition ? value : new Where(renamed);
  }

  if (value instanceof Fn) {
    const args = renameAll(value.args, visit);

    return args === value.args ? value : new Fn(value.fn, args);
  }

  if (value instanceof DialectAwareFn) {
    const args = renameAll(value.args, visit);
    const FnClass = value.constructor as new (...fnArgs: DialectAwareFn['args']) => DialectAwareFn;

    return args === value.args ? value : new FnClass(...(args as Expression[]));
  }

  if (value instanceof Cast) {
    const expression = visit(value.expression);

    return expression === value.expression ? value : new Cast(expression, value.type);
  }

  if (value instanceof JsonPath) {
    const expression = visit(value.expression);

    return expression === value.expression ? value : new JsonPath(expression, value.path);
  }

  if (value instanceof Literal) {
    if (hasSelect(value)) {
      return value;
    }

    const parts = renameAll(value.val, visit);

    return parts === value.val ? value : new Literal(parts as Array<Literal['val'][number]>);
  }

  if (value instanceof List) {
    const values = renameAll(value.values, visit);

    return values === value.values ? value : new List(values as unknown[]);
  }

  if (Array.isArray(value)) {
    return renameAll(value, item => visit(item, isCondition));
  }

  if (isPlainObject(value)) {
    let changed = false;
    const entries = Reflect.ownKeys(value).map(key => {
      const item = (value as Record<PropertyKey, unknown>)[key];
      const newKey =
        isCondition && !columnsOnly && typeof key === 'string'
          ? renameAssociationKey(key, rename)
          : key;
      const isLogicalOperator = key === Op.and || key === Op.or || key === Op.not;
      const newItem =
        key === Op.col && typeof item === 'string'
          ? renameColumnTable(item, rename)
          : visit(item, isCondition && isLogicalOperator);

      changed ||= newKey !== key || newItem !== item;

      return [newKey, newItem];
    });

    return changed ? Object.fromEntries(entries) : value;
  }

  return value;
}

/**
 * Applies {@link renameTableReferences} to the options of a tree of includes.
 *
 * A `separate` include is left as is: it is the root of its own query.
 *
 * @param includes Normalized include options, which are not mutated
 * @param rename Returns the new path of a table
 */
export function renameIncludeTableReferences<T extends IncludeWithReferences>(
  includes: T[],
  rename: RenameTablePath,
): T[] {
  // a "through" include is also listed in "include", and both must remain the same object
  const copies = new Map<IncludeWithReferences, IncludeWithReferences>();

  const copyInclude = (include: IncludeWithReferences): IncludeWithReferences => {
    if (include.separate) {
      return include;
    }

    let copy = copies.get(include);
    if (copy) {
      return copy;
    }

    copy = { ...include };
    copies.set(include, copy);

    for (const key of ['attributes', 'on', 'where'] as const) {
      if (include[key] !== undefined) {
        copy[key] = renameTableReferences(include[key], rename);
      }
    }

    if (include.through) {
      copy.through = copyInclude(include.through);
    }

    if (include.include) {
      copy.include = include.include.map(copyInclude);
    }

    return copy;
  };

  return includes.map(copyInclude) as T[];
}

/**
 * Maps the items of an array, and returns the array itself if none of them change.
 *
 * @param items
 * @param visit
 */
function renameAll(
  items: readonly unknown[],
  visit: (item: unknown) => unknown,
): readonly unknown[] {
  const renamed = items.map(item => visit(item));

  return renamed.some((item, i) => item !== items[i]) ? renamed : items;
}

function splitTablePath(tableAlias: string): string[] {
  return tableAlias.split(/->|\./);
}

/**
 * Renames the table of a column name such as `posts.city` or `posts->venue.city`.
 *
 * @param name
 * @param rename
 */
function renameColumnTable(name: string, rename: RenameTablePath): string {
  const separator = name.lastIndexOf('.');
  if (separator === -1) {
    return name;
  }

  const path = rename(splitTablePath(name.slice(0, separator)));

  return path ? `${path.join('->')}${name.slice(separator)}` : name;
}

/**
 * Renames the table of an attribute key such as `$posts.city$` or `$posts.data$.key`.
 *
 * @param key
 * @param rename
 */
function renameAssociationKey(key: string, rename: RenameTablePath): string {
  const match = /^\$([^$]+)\.([^$.]+)\$(.*)$/s.exec(key);
  if (!match) {
    return key;
  }

  const [, tableAlias, attributeName, suffix] = match;
  const path = rename(splitTablePath(tableAlias));

  return path ? `$${path.join('.')}.${attributeName}$${suffix}` : key;
}

function hasSelect(literal: Literal): boolean {
  return literal.val.some(part => {
    if (typeof part === 'string') {
      return /\bselect\b/i.test(part);
    }

    return part instanceof Literal && hasSelect(part);
  });
}
