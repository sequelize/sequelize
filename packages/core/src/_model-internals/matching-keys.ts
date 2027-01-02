import { AbstractDataType } from '../abstract-dialect/data-types.js';
import { BaseSqlExpression } from '../expression-builders/base-sql-expression.js';
import { Literal } from '../expression-builders/literal.js';
import type { Model, ModelStatic } from '../model.js';

/** The keys that were selected under an alias, by instance */
const aliasedKeys = new WeakMap<Model, Map<string, unknown>>();

/**
 * Selects the keys that match the rows of separate includes to their parents.
 * If the query selects another value under the name of a key, the key is also selected under an alias,
 * which is added to the "keyAliases" option and is not set on the instances.
 *
 * @param options The options of a query, or of one of its joined includes
 * @param isInSubQuery Whether the attributes are selected in the subquery of the query
 * @param tableAlias
 */
export function selectMatchingKeys(
  options: any,
  isInSubQuery: boolean = options.subQuery,
  tableAlias: string = options.model.name,
): void {
  const isInDerivedTable = isInSubQuery || Boolean(options.groupedLimit);

  if (options.matchingForeignKey) {
    selectMatchingKey(options, options.matchingForeignKey, isInDerivedTable, tableAlias);
  }

  for (const include of options.include ?? []) {
    if (include.separate) {
      selectMatchingKey(options, include.association.sourceKey, isInDerivedTable, tableAlias);
    } else {
      selectMatchingKeys(
        include,
        isInSubQuery && include.subQuery,
        options.parent ? `${tableAlias}->${include.as}` : include.as,
      );
    }
  }
}

function selectMatchingKey(
  options: any,
  attributeName: string,
  isInDerivedTable: boolean,
  tableAlias: string,
): void {
  const { attributes, model }: { attributes?: any[]; model: ModelStatic } = options;
  if (!attributes?.length || options.keyAliases?.has(attributeName)) {
    return;
  }

  const { modelDefinition, queryGenerator } = model;
  const formatOptions = { model, mainAlias: tableAlias };
  const names = attributes.map(attribute => {
    if (attribute instanceof Literal) {
      // The SQL can end with an alias or a column
      const sql = queryGenerator.formatSqlExpression(attribute, formatOptions);
      const match = /["`[]([^"`[\]]+)["`\]]\s*$|(\w+)\s*$/.exec(sql);

      return match?.[1] ?? match?.[2] ?? '';
    }

    return String(Array.isArray(attribute) ? attribute[1] : attribute);
  });

  const selections = attributes.filter((_, index) => names[index] === attributeName);
  if (selections.length === 0) {
    options.attributes = [...attributes, attributeName];
    options.originalAttributes = [...options.originalAttributes, attributeName];

    return;
  }

  const columnName = modelDefinition.getColumnNameLoose(attributeName);
  const column = queryGenerator.quoteIdentifier(columnName);
  const isKey = (attribute: any): boolean => {
    if (!Array.isArray(attribute)) {
      return attribute === attributeName;
    }

    const [value] = attribute;
    if (!(value instanceof BaseSqlExpression)) {
      return value === columnName;
    }

    const sql = queryGenerator
      .formatSqlExpression(value, formatOptions)
      // A query with GROUP BY can select the key as MAX(key)
      .replace(/^(?:MAX|MIN)\((.*)\)$/i, '$1');

    return sql === column || sql === `${queryGenerator.quoteIdentifier(tableAlias)}.${column}`;
  };

  // The last of several columns with the same name is used, but SQLite uses the first one of a derived table
  if (isInDerivedTable ? selections.every(isKey) : isKey(selections.at(-1))) {
    return;
  }

  const usedNames = new Set(
    [...names, ...modelDefinition.attributes.keys(), ...(options.includeNames ?? [])].map(name =>
      name.toLowerCase(),
    ),
  );
  let alias = 'sourceKey';
  for (let count = 2; usedNames.has(alias.toLowerCase()); count++) {
    alias = `sourceKey${count}`;
  }

  options.attributes = [...attributes, [columnName, alias]];
  options.keyAliases ??= new Map<string, string>();
  options.keyAliases.set(attributeName, alias);
}

/**
 * Takes the keys that were selected under an alias out of the values of a row, and stores them for {@link getMatchingKey}.
 *
 * @param instance
 * @param values
 * @param keyAliases
 */
export function storeAliasedKeys(
  instance: Model,
  values: Record<string, unknown>,
  keyAliases: ReadonlyMap<string, string>,
): void {
  const keys = new Map<string, unknown>();

  for (const [attributeName, alias] of keyAliases) {
    const { type } = instance.modelDefinition.attributes.get(attributeName)!;
    const value = values[alias];

    keys.set(
      attributeName,
      value != null && type instanceof AbstractDataType ? type.parseDatabaseValue(value) : value,
    );
    delete values[alias];
  }

  aliasedKeys.set(instance, keys);
}

/**
 * Returns the value of a key that {@link selectMatchingKeys} selected.
 *
 * @param instance
 * @param attributeName
 */
export function getMatchingKey(instance: Model, attributeName: string): unknown {
  const keys = aliasedKeys.get(instance);

  return keys?.has(attributeName)
    ? keys.get(attributeName)
    : instance.get(attributeName, { raw: true });
}
