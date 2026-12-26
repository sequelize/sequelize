import { isPlainObject } from '@sequelize/utils';
import { BaseSqlExpression } from '../expression-builders/base-sql-expression.js';
import type { ModelDefinition } from '../model-definition.js';
import { Op } from '../operators.js';

function isCastableWhereValue(value: unknown, operator?: symbol): boolean {
  if (value === null || value === undefined) {
    return false;
  }

  if (typeof value === 'boolean' && (operator === Op.is || operator === Op.isNot)) {
    return false;
  }

  if (value instanceof BaseSqlExpression) {
    return false;
  }

  if (isPlainObject(value) && Op.col in value) {
    return false;
  }

  return true;
}

function castSingleWhereAttributeValue(
  modelDefinition: ModelDefinition,
  attributeName: string,
  value: unknown,
): unknown {
  const attributeDefinition = modelDefinition.attributes.get(attributeName);
  if (!attributeDefinition?.set) {
    return value;
  }

  const dataValues: Record<string, unknown> = {};
  const whereValueInstance = {
    dataValues,
    getDataValue(key: string) {
      return dataValues[key];
    },
    setDataValue(key: string, val: unknown) {
      dataValues[key] = val;
    },
    modelDefinition,
  } as Parameters<NonNullable<typeof attributeDefinition.set>>[0];

  attributeDefinition.set.call(whereValueInstance, value);

  return dataValues[attributeName];
}

/**
 * Applies a model attribute's custom setter to a value taken from a `where` clause,
 * so the value is transformed the same way it would be when persisting the attribute.
 *
 * @param modelDefinition
 * @param attributeName
 * @param value
 * @param operator
 */
export function castWhereAttributeValue(
  modelDefinition: ModelDefinition,
  attributeName: string,
  value: unknown,
  operator?: symbol,
): unknown {
  if (!modelDefinition.attributesWithSetters.has(attributeName)) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(item => {
      if (!isCastableWhereValue(item, operator)) {
        return item;
      }

      return castSingleWhereAttributeValue(modelDefinition, attributeName, item);
    });
  }

  if (!isCastableWhereValue(value, operator)) {
    return value;
  }

  return castSingleWhereAttributeValue(modelDefinition, attributeName, value);
}
