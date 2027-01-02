import { isPlainObject } from '@sequelize/utils';
import { AssociationPath } from '../expression-builders/association-path.js';
import { BaseSqlExpression } from '../expression-builders/base-sql-expression.js';
import type { IncludeOptions } from '../model.js';
import { Op } from '../operators.js';
import { parseAttributeSyntax } from '../utils/attribute-syntax.js';
import { PojoWhere } from './where-sql-builder.js';

interface ValidatedInclude extends IncludeOptions {
  include?: ValidatedInclude[];
}

export function isAssociationReference(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.startsWith('$') &&
    value.includes('.') &&
    value.includes('$', 1)
  );
}

// Only a null test on a non-nullable key proves that this join cannot multiply a parent.
function matchesMissingAssociation(include: ValidatedInclude, where: unknown): boolean {
  if (!include.model || !isPlainObject(where) || Reflect.ownKeys(where).length !== 1) {
    return false;
  }

  const [key] = Object.keys(where);
  if (!isAssociationReference(key)) {
    return false;
  }

  const path = parseAttributeSyntax(key);
  const value = where[key];

  return (
    path instanceof AssociationPath &&
    path.associationPath.length === 1 &&
    path.associationPath[0] === include.as &&
    include.model.modelDefinition.primaryKeysAttributeNames.has(path.attributeName) &&
    (value === null ||
      (isPlainObject(value) && Reflect.ownKeys(value).length === 1 && value[Op.is] === null))
  );
}

export function getAssociationPagination(
  includes: ValidatedInclude[],
  where: unknown,
  order: unknown,
): 'simple' | 'joined' | undefined {
  function needsJoin(value: unknown, isOrder = false): boolean {
    if (value instanceof AssociationPath) {
      let children = includes;
      for (const alias of value.associationPath) {
        const include = children.find(child => child.as === alias);
        if (!include || include.separate) {
          return false;
        }

        if (!include.subQuery || isOrder) {
          return true;
        }

        children = include.include ?? [];
      }

      return false;
    }

    if (Array.isArray(value)) {
      return value.some(item => needsJoin(item, isOrder));
    }

    if (isOrder && isAssociationReference(value)) {
      return needsJoin(parseAttributeSyntax(value), true);
    }

    if (isPlainObject(value) || value instanceof BaseSqlExpression || value instanceof PojoWhere) {
      return Reflect.ownKeys(value).some(key => {
        if (isAssociationReference(key) && needsJoin(parseAttributeSyntax(key), isOrder)) {
          return true;
        }

        return needsJoin(Reflect.get(value, key), isOrder);
      });
    }

    return false;
  }

  if (!needsJoin(where) && !needsJoin(order, true)) {
    return undefined;
  }

  return includes.length === 1 && matchesMissingAssociation(includes[0], where)
    ? 'simple'
    : 'joined';
}
