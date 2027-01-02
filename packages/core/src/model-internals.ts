import { cloneDeepPlainValues, freezeDescendants } from '@sequelize/utils';
import NodeUtil from 'node:util';
import {
  AbstractDataType,
  BOOLEAN,
  BaseIntegerDataType,
  CHAR,
  CITEXT,
  DATE,
  DATEONLY,
  ENUM,
  STRING,
  TEXT,
  UUID,
} from './abstract-dialect/data-types.js';
import type { IndexOptions, TableNameWithSchema } from './abstract-dialect/query-interface.js';
import { getRowKeyAttributeNames } from './abstract-dialect/query.js';
import type { WhereAttributeHash } from './abstract-dialect/where-sql-builder-types.js';
import { EagerLoadingError } from './errors/index.js';
import { BaseSqlExpression } from './expression-builders/base-sql-expression.js';
import type { ModelDefinition } from './model-definition.js';
import type { Attributes, Filterable, Model, ModelStatic, Transactionable } from './model.js';
import type { Sequelize } from './sequelize.js';
import { isDevEnv } from './utils/check.js';
import { mapFinderOptions } from './utils/format.js';
import { isModelStatic } from './utils/model-utils.js';
// TODO: strictly type this file during the TS migration of model.js

// The goal of this file is to include the different private methods that are currently present on the Model class.
// This reduces the risk of having a user implement a static method with the same name as us in their Model subclass,
// it also prevents accessing internal methods.

export function _validateIncludedElements(options: any, tableNames: any = {}) {
  if (!isModelStatic(options.model)) {
    throw new TypeError('options.model must be provided, and a Model subclass.');
  }

  const ModelSubclass = options.model;

  options.includeNames = [];
  options.includeMap = {};

  /* Legacy */
  options.hasSingleAssociation = false;
  options.hasMultiAssociation = false;

  if (!options.parent) {
    options.topModel = options.model;
    options.topLimit = options.limit;
  }

  const isInSeparateQuery = Boolean(
    options.parent && (options.separate || options.isInSeparateQuery),
  );

  options.include = options.include.map((include: any) => {
    include = ModelSubclass._conformInclude(include, options.model);
    include.parent = options;
    include.topLimit = options.topLimit;
    include.isInSeparateQuery = isInSeparateQuery;

    ModelSubclass._validateIncludedElement.call(options.model, include, tableNames, options);

    if (include.duplicating === undefined) {
      include.duplicating = include.association.isMultiAssociation;
    }

    include.hasDuplicating = include.hasDuplicating || include.duplicating;
    include.hasRequired = include.hasRequired || include.required;

    options.hasDuplicating = options.hasDuplicating || include.hasDuplicating;
    options.hasRequired = options.hasRequired || include.required;

    options.hasWhere = options.hasWhere || include.hasWhere || Boolean(include.where);

    return include;
  });

  for (const include of options.include) {
    include.hasParentWhere = options.hasParentWhere || Boolean(options.where);
    include.hasParentRequired = options.hasParentRequired || Boolean(options.required);

    if (include.separate || isInSeparateQuery) {
      include.subQueryFilter = false;
    } else if (include.subQuery !== false && options.hasDuplicating && options.topLimit) {
      if (include.duplicating) {
        include.subQuery = include.subQuery || false;
        include.subQueryFilter = include.required;
      } else {
        include.subQuery = include.hasRequired;
        include.subQueryFilter = false;
      }
    } else {
      include.subQuery = include.subQuery || false;
      if (include.duplicating) {
        include.subQueryFilter = include.subQuery;
      } else {
        include.subQueryFilter = false;
        include.subQuery = include.subQuery || (include.hasParentRequired && include.hasRequired);
      }
    }

    options.includeMap[include.as] = include;
    options.includeNames.push(include.as);

    // Set top level options
    if (options.topModel === options.model && options.subQuery === undefined && options.topLimit) {
      if (include.subQuery) {
        options.subQuery = include.subQuery;
      } else if (include.hasDuplicating) {
        options.subQuery = true;
      }
    }

    /* Legacy */
    options.hasIncludeWhere =
      options.hasIncludeWhere || include.hasIncludeWhere || Boolean(include.where);
    options.hasIncludeRequired =
      options.hasIncludeRequired || include.hasIncludeRequired || Boolean(include.required);

    if (include.association.isMultiAssociation || include.hasMultiAssociation) {
      options.hasMultiAssociation = true;
    }

    if (include.association.isSingleAssociation || include.hasSingleAssociation) {
      options.hasSingleAssociation = true;
    }
  }

  if (options.topModel === options.model && options.subQuery === undefined) {
    options.subQuery = false;
  }

  return options;
}

export function combineIncludes(a: any, b: any): any {
  if (a == null) {
    return b;
  }

  if (b == null) {
    return a;
  }

  if (!Array.isArray(a) || !Array.isArray(b)) {
    throw new TypeError(
      'Includes should have already been normalized before calling this method, but it received something else than an array.',
    );
  }

  const combinedIncludes = [...a];

  for (const newInclude of b) {
    const existingIndex = combinedIncludes.findIndex(include => {
      if (!include.association || !newInclude.association) {
        throw new TypeError('Include should have been normalized');
      }

      return include.association === newInclude.association;
    });

    if (existingIndex === -1) {
      combinedIncludes.push(newInclude);
      continue;
    }

    const ModelClass = newInclude.model;
    // _assignOptions *must* be called on the class of the Include's Model,
    //  otherwise the Include's includes won't be checked correctly.
    ModelClass._assignOptions(combinedIncludes[existingIndex], newInclude);
  }

  return combinedIncludes;
}

/**
 * Joined rows are grouped by the keys of their models, so the query must select these keys.
 * The names of the keys that this function adds are stored in `rowKeyAliases`.
 * A key gets an alias if the query selects another value under its name.
 *
 * @param options The validated options of the query, or of one of its includes
 * @param query The validated options of the query
 * @param path The names of the associations that lead to the include
 */
export function selectRowKeys(options: any, query: any = options, path: string[] = []): void {
  for (const include of options.include ?? []) {
    if (!include.separate) {
      selectRowKeys(include, query, [...path, include.as]);
    }
  }

  const { model } = options;
  const { modelDefinition, queryGenerator } = model;

  if (!Array.isArray(options.attributes)) {
    model._expandAttributes(options);
    mapFinderOptions(options, model);
  }

  removeRowKeyAliases(options);

  const { attributes } = options;
  if (attributes.length === 0) {
    return;
  }

  const isRoot = options === query;
  const mainAlias = isRoot ? model.name : path.join('->');

  function getSql(value: unknown): string {
    if (value instanceof BaseSqlExpression) {
      const { replacements } = query;

      return queryGenerator.formatSqlExpression(value, { mainAlias, model, replacements });
    }

    return `${queryGenerator.quoteIdentifier(mainAlias)}.${queryGenerator.quoteIdentifier(value)}`;
  }

  function getResultName(attribute: unknown): string {
    if (attribute instanceof BaseSqlExpression) {
      // The SQL of a literal ends with its alias
      const match = /(?:^|[\s.)])(?:["`[]([^"`[\]]+)["`\]]|(\w+))\s*$/.exec(getSql(attribute));

      return match?.[1] ?? match?.[2] ?? '';
    }

    return [...path, Array.isArray(attribute) ? attribute[1] : attribute].join('.');
  }

  const resultNames: string[] = attributes.map(getResultName);

  const keys = getRowKeyAttributeNames(model).map(name => {
    const columnName = modelDefinition.getColumnNameLoose(name);
    const columnSql = [getSql(columnName)];
    if (isRoot) {
      columnSql.push(queryGenerator.quoteIdentifier(columnName));
    }

    const resultName = getResultName(name);
    const selections = attributes.filter((_: unknown, i: number) => resultNames[i] === resultName);
    const ownSelections = selections.filter((attribute: unknown) =>
      columnSql.includes(getSql(Array.isArray(attribute) ? attribute[0] : attribute)),
    );

    return { name, columnName, columnSql, selections, ownSelections };
  });

  const replacedKeys =
    isRoot && !query.hasMultiAssociation
      ? []
      : keys.filter(({ selections, ownSelections }) => ownSelections.length < selections.length);
  // `originalAttributes` is not set if the attributes of an include come from a scope
  const missingKeys =
    query.hasMultiAssociation && options.originalAttributes
      ? keys.filter(({ selections }) => selections.length === 0)
      : [];
  const unselectedKeys = [...replacedKeys, ...missingKeys];
  if (unselectedKeys.length === 0) {
    return;
  }

  const group: string[] = [query.group ?? []]
    .flat()
    .map(item => queryGenerator.aliasGrouping(item, query.model, query.model.name, query));
  // Without a group, most databases reject a column next to an aggregate. The primary key has already been added.
  const canAddKeys =
    group.length > 0
      ? unselectedKeys.every(({ columnSql }) => columnSql.some(sql => group.includes(sql)))
      : model.primaryKeyAttributes.length > 0 ||
        !attributes.every(
          (attribute: unknown) =>
            (Array.isArray(attribute) ? attribute[0] : attribute) instanceof BaseSqlExpression,
        );
  if (!canAddKeys) {
    options.hasUnselectedRowKey = true;

    return;
  }

  const attributeNames: string[] = [...modelDefinition.attributes.keys()];
  const usedNames = new Set(
    [...resultNames, ...attributeNames.map(getResultName)].map(name => name.toLowerCase()),
  );
  let aliasIndex = 0;
  for (const { name } of replacedKeys) {
    do {
      aliasIndex++;
    } while (usedNames.has(getResultName(`row_key_${aliasIndex}`).toLowerCase()));

    options.rowKeyAliases[name] = `row_key_${aliasIndex}`;
  }

  for (const { name } of missingKeys) {
    options.rowKeyAliases[name] = name;
  }

  // A query only returns the last value that it selects under a name
  const unusedSelections = new Set(
    replacedKeys.flatMap(({ selections, ownSelections }) =>
      ownSelections.filter((attribute: unknown) => attribute !== selections.at(-1)),
    ),
  );
  options.originalAttributes ??= attributes;
  options.attributes = [
    ...attributes.filter((attribute: unknown) => !unusedSelections.has(attribute)),
    ...unselectedKeys.map(({ name, columnName }) => {
      const alias = options.rowKeyAliases[name];

      return alias === columnName ? columnName : [columnName, alias];
    }),
  ];
}

/**
 * Removes what {@link selectRowKeys} added to the options of a previous query, as `reload` uses these options again.
 *
 * @param options
 */
function removeRowKeyAliases(options: any): void {
  const aliases = Object.values(options.rowKeyAliases ?? {});
  for (const listName of ['attributes', 'originalAttributes']) {
    options[listName] = options[listName]?.filter(
      (attribute: unknown) =>
        !aliases.includes(Array.isArray(attribute) ? attribute[1] : attribute),
    );
  }

  options.rowKeyAliases = {};
  options.hasUnselectedRowKey = false;
}

export function throwInvalidInclude(include: any): never {
  throw new EagerLoadingError(`Invalid Include received. Include has to be either a Model, an Association, the name of an association, or a plain object compatible with IncludeOptions.
Got ${NodeUtil.inspect(include)} instead`);
}

export function setTransactionFromCls(options: Transactionable, sequelize: Sequelize): void {
  if (
    options.transaction &&
    options.connection &&
    options.connection !== options.transaction.getConnection()
  ) {
    throw new Error(
      `You are using mismatching "transaction" and "connection" options. Please pass either one of them, or make sure they're both using the same connection.`,
    );
  }

  if (options.transaction === undefined && options.connection == null) {
    const currentTransaction = sequelize.getCurrentClsTransaction();
    if (currentTransaction) {
      options.transaction = currentTransaction;
    }
  }

  if (options.connection) {
    const clsTransaction = sequelize.getCurrentClsTransaction();
    const transactionConnection = clsTransaction?.getConnectionIfExists();
    if (transactionConnection && transactionConnection === options.connection) {
      options.transaction = clsTransaction;
    }
  } else {
    const connection = options.transaction?.getConnectionIfExists();
    if (connection) {
      options.connection = connection;
    }
  }
}

export function conformIndex(index: IndexOptions): IndexOptions {
  if (!index.fields) {
    throw new Error('Missing "fields" property for index definition');
  }

  index = { ...index };

  if (index.type && index.type.toLowerCase() === 'unique') {
    index.unique = true;
    delete index.type;
  }

  return index;
}

/**
 * Returns the names of the columns an index is made of.
 * The fields of an index can be column names or objects with a `name` property (to set options like `order`).
 * `attribute` is a legacy alias of `name` that addIndexQuery still accepts, so it is accepted here too.
 *
 * Returns null if the index includes something that is not a column, like an expression,
 * as such an index cannot be used to infer the conflict target of an upsert.
 *
 * @param index The index
 */
export function getIndexColumnNames(index: IndexOptions): string[] | null {
  const columnNames: string[] = [];

  for (const field of index.fields ?? []) {
    if (typeof field === 'string') {
      columnNames.push(field);
      continue;
    }

    if (field instanceof BaseSqlExpression) {
      return null;
    }

    // @ts-expect-error -- "attribute" is missing from the typings. See https://github.com/sequelize/sequelize/issues/18567
    const columnName: unknown = field?.name ?? field?.attribute;
    if (typeof columnName !== 'string') {
      return null;
    }

    columnNames.push(columnName);
  }

  return columnNames;
}

export function getPrimaryKeyValueOrThrow(instance: Model, attributeName: string): unknown {
  const attrVal = instance.get(attributeName, { raw: true });
  if (attrVal == null) {
    throw new TypeError(
      `This model instance method needs to be able to identify the entity in a stable way, but this model instance is missing the value of its primary key "${attributeName}". Make sure that attribute was not excluded when retrieving the model from the database.`,
    );
  }

  return attrVal;
}

/**
 * Returns a Where Object that can be used to uniquely select this instance, using the instance's primary keys.
 *
 * @param instance The instance for which the where options should be built.
 * @param checkVersion include version attribute in where hash
 * @param nullIfImpossible return null instead of throwing an error if the instance is missing its
 *   primary keys and therefore no Where object can be built.
 */
export function getModelPkWhere<M extends Model>(
  instance: M,
  checkVersion?: boolean,
  nullIfImpossible?: boolean,
): WhereAttributeHash<Attributes<M>> | null {
  const modelDefinition = instance.modelDefinition;

  if (modelDefinition.primaryKeysAttributeNames.size === 0) {
    if (nullIfImpossible) {
      return null;
    }

    assertHasPrimaryKey(modelDefinition);
  }

  const where = Object.create(null);

  for (const attributeName of modelDefinition.primaryKeysAttributeNames) {
    const attrVal = nullIfImpossible
      ? instance.get(attributeName, { raw: true })
      : getPrimaryKeyValueOrThrow(instance, attributeName);

    // nullIfImpossible case
    if (attrVal == null) {
      return null;
    }

    where[attributeName] = attrVal;
  }

  const versionAttr = modelDefinition.versionAttributeName;
  if (checkVersion && versionAttr) {
    where[versionAttr] = instance.get(versionAttr, { raw: true });
  }

  return where;
}

export function assertHasPrimaryKey(modelDefinition: ModelDefinition<any>) {
  if (modelDefinition.primaryKeysAttributeNames.size === 0) {
    throw new Error(
      `This model instance method needs to be able to identify the entity in a stable way, but the model does not have a primary key attribute definition.
Either add a primary key to this model, or use one of the following alternatives:

- instance methods "save", "update", "decrement", "increment": Use the static "update" method instead.
- instance method "reload": Use the static "findOne" method instead.
- instance methods "destroy" and "restore": use the static "destroy" and "restore" methods instead.
        `.trim(),
    );
  }
}

export function assertHasWhereOptions(options: Filterable | undefined): void {
  if (options?.where == null) {
    throw new Error(
      'As a safeguard, this method requires explicitly specifying a "where" option. If you actually mean to delete all rows in the table, set the option to a dummy condition such as sql`1 = 1`.',
    );
  }
}

/**
 * Resolves the physical table name for a sync/drop call that may override the schema.
 *
 * @param model
 * @param options
 * @param options.schema Schema to sync or drop into, when the model does not already use another schema.
 */
export function getTableNameWithSyncSchema(
  model: ModelStatic,
  options?: { schema?: string },
): TableNameWithSchema {
  const tableName: TableNameWithSchema = { ...model.table };
  if (options?.schema && options.schema !== tableName.schema) {
    // Some users sync the same set of tables in different schemas for various reasons
    // They then set `searchPath` when running a query to use different schemas.
    // See https://github.com/sequelize/sequelize/pull/15274#discussion_r1020770364
    // We only allow this if the tables are in the default schema, because we need to ensure that
    // all tables are in the same schema to prevent collisions and `searchPath` only works if we don't specify the schema
    // (which we don't for the default schema)
    if (tableName.schema !== model.sequelize.dialect.getDefaultSchema()) {
      throw new Error(
        `The "schema" option can only be used on models that do not already specify a schema, or that are using the default schema. Model ${model.name} already specifies schema ${tableName.schema}`,
      );
    }

    tableName.schema = options.schema;
  }

  return tableName;
}

export function ensureOptionsAreImmutable<T extends object>(options: T): T {
  if (isDevEnv()) {
    // Users should not mutate any mutable value inside `options`, and instead mutate the `options` object directly
    // This ensures `options` remains immutable while limiting ourselves to a shallow clone in production,
    // improving performance.
    return freezeDescendants(cloneDeepPlainValues(options, true));
  }

  return options;
}

function isReturnedUnchanged(type: unknown): boolean {
  if (type instanceof DATE) {
    return (type.options.precision ?? 3) >= 3;
  }

  return (
    !(type instanceof CHAR) &&
    [BOOLEAN, BaseIntegerDataType, CITEXT, DATEONLY, ENUM, STRING, TEXT, UUID].some(
      unchangedType => type instanceof unchangedType,
    )
  );
}

export function alignRowsWithRecords(model: ModelStatic, records: any[], rows: any[]): any[] {
  const { columns, primaryKeysAttributeNames } = model.modelDefinition;
  const primaryKey = Array.from(primaryKeysAttributeNames, name =>
    model.modelDefinition.getColumnName(name),
  );
  const isGenerated = (column: string) =>
    primaryKey.includes(column) && records.every(record => record[column] == null);
  const uniqueKeys = [
    primaryKey,
    ...model
      .getIndexes()
      .filter(index => index.unique)
      .map(index => (index.where ? null : getIndexColumnNames(index)) ?? []),
  ].filter(key => !key.some(isGenerated));
  const isUuidLowercased = model.sequelize.dialect.name === 'postgres';

  function isKnown(record: any, column: string): boolean {
    const value = record[column];
    if (value == null) {
      return !primaryKey.includes(column) && !columns.get(column)!.autoIncrement;
    }

    return isReturnedUnchanged(columns.get(column)!.type)
      ? typeof value !== 'object' || value instanceof Date
      : !(value instanceof BaseSqlExpression);
  }

  function getText(values: any, column: string, isRow: boolean): string | undefined {
    const { type } = columns.get(column)!;
    const isParsed = isRow && values[column] != null && type instanceof AbstractDataType;
    const value = isParsed ? type.parseDatabaseValue(values[column]) : values[column];
    if (value == null) {
      return undefined;
    }

    if (!isReturnedUnchanged(type)) {
      return 'not null';
    }

    if (value instanceof Date) {
      return String(value.getTime());
    }

    const text = String(value);

    return isUuidLowercased && type instanceof UUID ? text.toLowerCase() : text;
  }

  const comparableKeys = uniqueKeys.filter(
    key =>
      key.length > 0 &&
      key.every(
        column =>
          isReturnedUnchanged(columns.get(column)?.type) &&
          rows.every(row => Object.hasOwn(row, column)) &&
          records.every(record => isKnown(record, column)),
      ),
  );

  function getKeyTexts(values: any, isRow: boolean): Array<string | undefined> {
    return comparableKeys.map((key, i) => {
      const texts = key.map(column => getText(values, column, isRow));

      return texts.includes(undefined) ? undefined : JSON.stringify([i, ...texts]);
    });
  }

  const rowsByKeyText = new Map<string | undefined, any>();
  for (const row of rows) {
    for (const text of getKeyTexts(row, true)) {
      rowsByKeyText.set(text, row);
    }
  }

  const matchesByRow = new Map<any, Array<{ i: number; record: any; isComplete: boolean }>>();
  for (const [i, record] of records.entries()) {
    const keyTexts = getKeyTexts(record, false);
    const matchingRows = new Set(keyTexts.filter(Boolean).map(text => rowsByKeyText.get(text)));
    const [row] = matchingRows;
    if (!row || matchingRows.size > 1) {
      continue;
    }

    const isComplete = keyTexts.length === uniqueKeys.length && keyTexts.every(Boolean);
    const matches = matchesByRow.get(row) ?? [];
    matches.push({ i, record, isComplete });
    matchesByRow.set(row, matches);
  }

  const areEqual = (record: any, otherRecord: any) =>
    [...columns.keys()].every(column =>
      NodeUtil.isDeepStrictEqual(record[column] ?? null, otherRecord[column] ?? null),
    );
  const alignedRows: any[] = [];
  for (const [row, matches] of matchesByRow) {
    const [first] = matches;
    const hasValueOfRow = (record: any, column: string) =>
      getText(record, column, false) === getText(row, column, true);
    // If no record has the value of the row, the database changed it.
    const comparedColumns = [...columns.keys()].filter(
      column =>
        matches.length > 1 &&
        Object.hasOwn(row, column) &&
        matches.every(({ record }) => isKnown(record, column)) &&
        matches.some(({ record }) => hasValueOfRow(record, column)),
    );
    const candidates = matches.filter(({ record }) =>
      comparedColumns.every(column => hasValueOfRow(record, column)),
    );
    // If only a later record fits, the first one was skipped, or the database changed its values.
    if (
      candidates[0] === first &&
      (first.isComplete || candidates.every(({ record }) => areEqual(record, first.record)))
    ) {
      alignedRows[first.i] = row;
    }
  }

  return alignedRows;
}
