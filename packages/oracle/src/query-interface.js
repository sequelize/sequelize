// Copyright (c) 2025, Oracle and/or its affiliates. All rights reserved

import { AbstractQueryInterface, QueryTypes } from '@sequelize/core';
import { getIndexColumnNames } from '@sequelize/core/_non-semver-use-at-your-own-risk_/model-internals.js';
import { isWhereEmpty } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/query-builder-utils.js';
import { assertNoReservedBind } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/sql.js';
import { OracleQueryInterfaceInternal } from './query-interface.internal.js';

export class OracleQueryInterface extends AbstractQueryInterface {
  constructor(dialect, internalQueryInterface) {
    super(dialect, internalQueryInterface ?? new OracleQueryInterfaceInternal(dialect));
  }

  async upsert(tableName, insertValues, updateValues, where, options) {
    if (options.bind) {
      assertNoReservedBind(options.bind);
    }

    options = { ...options };

    const model = options.model;
    const primaryKeys = Object.values(model.primaryKeys).map(item => item.field);
    const uniqueKeys = Object.values(model.uniqueKeys)
      .filter(c => c.fields.length > 0)
      .map(c => c.fields);
    const indexKeys = Object.values(model.getIndexes())
      .filter(c => c.unique && c.fields.length > 0)
      .map(c => getIndexColumnNames(c))
      .filter(columnNames => columnNames != null);

    options.type = QueryTypes.UPSERT;
    options.updateOnDuplicate = Object.keys(updateValues);
    options.upsertKeys = [];

    // For fields in updateValues, try to find a constraint or unique index
    // that includes given field. Only first matching upsert key is used.
    for (const field of options.updateOnDuplicate) {
      const uniqueKey = uniqueKeys.find(fields => fields.includes(field));
      if (uniqueKey) {
        options.upsertKeys = uniqueKey;
        break;
      }

      const indexKey = indexKeys.find(fields => fields.includes(field));
      if (indexKey) {
        options.upsertKeys = indexKey;
        break;
      }
    }

    // Always use PK, if no constraint available OR update data contains PK
    if (
      options.upsertKeys.length === 0 ||
      options.updateOnDuplicate.some(field => primaryKeys.includes(field))
    ) {
      options.upsertKeys = primaryKeys;
    }

    const hasConflictFields = Boolean(options.conflictFields?.length);
    options.upsertKeys = [
      ...new Set(hasConflictFields ? options.conflictFields : options.upsertKeys),
    ];

    if (
      hasConflictFields ||
      isWhereEmpty(where) ||
      primaryKeys.some(columnName => where[columnName] === null)
    ) {
      const candidateKeys = hasConflictFields
        ? [options.upsertKeys]
        : [options.upsertKeys, ...uniqueKeys, ...indexKeys];
      const matchedKey = candidateKeys.find(
        columnNames =>
          columnNames.length > 0 &&
          columnNames.every(columnName => insertValues[columnName] != null),
      );

      where = {};
      for (const columnName of matchedKey ?? []) {
        const attribute = model.modelDefinition.columns.get(columnName);
        where[attribute?.attributeName ?? columnName] = insertValues[columnName];
      }

      updateValues = Object.fromEntries(
        Object.entries(updateValues).filter(
          ([columnName, value]) => value != null || !primaryKeys.includes(columnName),
        ),
      );
    }

    if (typeof tableName === 'object') {
      tableName = tableName.tableName;
    }

    const sql = this.queryGenerator.upsertQuery(
      tableName,
      insertValues,
      updateValues,
      where,
      model,
      options,
    );
    // we need set this to undefined otherwise sequelize would raise an error
    // Error: Both `sql.bind` and `options.bind` cannot be set at the same time
    if (sql.bind) {
      options.bind = undefined;
    }

    return await this.sequelize.query(sql, options);
  }
}
