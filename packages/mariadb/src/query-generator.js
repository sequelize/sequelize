import { normalizeDataType } from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/data-types-utils.js';
import { joinSQLFragments } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/join-sql-fragments.js';
import {
  findForeignKeyReference,
  hasForeignKeyReference,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/sql.js';
import { isPlainObject } from '@sequelize/utils';
import semver from 'semver';
import { MariaDbQueryGeneratorTypeScript } from './query-generator-typescript.internal.js';

export class MariaDbQueryGenerator extends MariaDbQueryGeneratorTypeScript {
  createTableQuery(tableName, attributes, options) {
    options = {
      engine: 'InnoDB',
      charset: null,
      rowFormat: null,
      ...options,
    };

    const primaryKeys = [];
    const foreignKeys = {};
    const attrStr = [];

    for (const attr in attributes) {
      if (!Object.hasOwn(attributes, attr)) {
        continue;
      }

      const dataType = attributes[attr];
      let match;

      if (dataType.includes('PRIMARY KEY')) {
        primaryKeys.push(attr);

        if (hasForeignKeyReference(dataType, { backslashEscapes: true })) {
          // MariaDB doesn't support inline REFERENCES declarations: move to the end
          match = dataType.match(/^(.+) (REFERENCES.*)$/);
          attrStr.push(`${this.quoteIdentifier(attr)} ${match[1].replace('PRIMARY KEY', '')}`);
          foreignKeys[attr] = match[2];
        } else {
          attrStr.push(`${this.quoteIdentifier(attr)} ${dataType.replace('PRIMARY KEY', '')}`);
        }
      } else if (hasForeignKeyReference(dataType, { backslashEscapes: true })) {
        // MariaDB doesn't support inline REFERENCES declarations: move to the end
        match = dataType.match(/^(.+) (REFERENCES.*)$/);
        attrStr.push(`${this.quoteIdentifier(attr)} ${match[1]}`);
        foreignKeys[attr] = match[2];
      } else {
        attrStr.push(`${this.quoteIdentifier(attr)} ${dataType}`);
      }
    }

    const table = this.quoteTable(tableName);
    let attributesClause = attrStr.join(', ');
    const pkString = primaryKeys.map(pk => this.quoteIdentifier(pk)).join(', ');

    if (options.uniqueKeys) {
      for (const [key, columns] of Object.entries(options.uniqueKeys)) {
        const indexName = Array.isArray(options.uniqueKeys)
          ? `uniq_${tableName}_${columns.fields.join('_')}`
          : key;

        attributesClause += `, UNIQUE ${this.quoteIdentifier(indexName)} (${columns.fields
          .map(field => this.quoteIdentifier(field))
          .join(', ')})`;
      }
    }

    if (pkString.length > 0) {
      attributesClause += `, PRIMARY KEY (${pkString})`;
    }

    for (const fkey in foreignKeys) {
      if (Object.hasOwn(foreignKeys, fkey)) {
        attributesClause += `, FOREIGN KEY (${this.quoteIdentifier(fkey)}) ${foreignKeys[fkey]}`;
      }
    }

    return joinSQLFragments([
      'CREATE TABLE IF NOT EXISTS',
      table,
      `(${attributesClause})`,
      `ENGINE=${options.engine}`,
      options.comment &&
        typeof options.comment === 'string' &&
        `COMMENT ${this.escape(options.comment)}`,
      options.charset && `DEFAULT CHARSET=${options.charset}`,
      options.collate && `COLLATE ${options.collate}`,
      options.initialAutoIncrement && `AUTO_INCREMENT=${options.initialAutoIncrement}`,
      options.rowFormat && `ROW_FORMAT=${options.rowFormat}`,
      ';',
    ]);
  }

  addColumnQuery(table, key, dataType, options = {}) {
    const ifNotExists = options.ifNotExists ? 'IF NOT EXISTS' : '';

    const column = isPlainObject(dataType) ? dataType : { type: dataType };

    dataType = {
      ...column,
      field: key,
      type: normalizeDataType(column.type, this.dialect),
    };

    return joinSQLFragments([
      'ALTER TABLE',
      this.quoteTable(table),
      'ADD',
      ifNotExists,
      this.quoteIdentifier(key),
      this.attributeToSql(dataType, {
        context: 'addColumn',
        tableOrModel: table,
      }),
      ';',
    ]);
  }

  changeColumnQuery(tableName, attributes) {
    const attrString = [];
    const constraintString = [];

    for (const attributeName in attributes) {
      const attrName = this.quoteIdentifier(attributeName);
      let definition = attributes[attributeName];
      const referencesIndex = findForeignKeyReference(definition, { backslashEscapes: true });
      if (referencesIndex !== -1) {
        definition = definition.slice(referencesIndex);
        constraintString.push(`FOREIGN KEY (${attrName}) ${definition}`);
      } else {
        attrString.push(`${attrName} ${attrName} ${definition}`);
      }
    }

    return joinSQLFragments([
      'ALTER TABLE',
      this.quoteTable(tableName),
      attrString.length && `CHANGE ${attrString.join(', ')}`,
      constraintString.length && `ADD ${constraintString.join(', ')}`,
      ';',
    ]);
  }

  renameColumnQuery(tableName, attrBefore, attributes) {
    // MariaDB < 10.5.2 does not have RENAME COLUMN
    const databaseVersion = this.dialect.sequelize.getDatabaseVersionIfExist();
    const supportsRenameColumn = databaseVersion == null || semver.gte(databaseVersion, '10.5.2');

    const attrString = [];

    for (const attrName in attributes) {
      if (supportsRenameColumn) {
        attrString.push(`${this.quoteIdentifier(attrBefore)} TO ${this.quoteIdentifier(attrName)}`);
      } else {
        const definition = attributes[attrName];
        attrString.push(
          `${this.quoteIdentifier(attrBefore)} ${this.quoteIdentifier(attrName)} ${definition}`,
        );
      }
    }

    return joinSQLFragments([
      'ALTER TABLE',
      this.quoteTable(tableName),
      supportsRenameColumn ? 'RENAME COLUMN' : 'CHANGE',
      attrString.join(', '),
      ';',
    ]);
  }
}
