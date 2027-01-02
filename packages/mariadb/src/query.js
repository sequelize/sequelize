import {
  AbstractQuery,
  DataTypes,
  DatabaseError,
  ForeignKeyConstraintError,
  QueryTypes,
  UniqueConstraintError,
  UnknownConstraintError,
  ValidationErrorItem,
} from '@sequelize/core';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import { inspect } from '@sequelize/utils';

const ER_BAD_NULL_ERROR = 1048;
const ER_DUP_ENTRY = 1062;
const ER_DEADLOCK = 1213;
const ER_ROW_IS_REFERENCED = 1451;
const ER_NO_REFERENCED_ROW = 1452;
const ER_CANT_DROP_FIELD_OR_KEY = 1091;

const debug = logger.debugContext('sql:mariadb');

export class MariaDbQuery extends AbstractQuery {
  constructor(connection, sequelize, options) {
    super(connection, sequelize, { showWarnings: false, ...options });
  }

  async run(sql, parameters) {
    this.sql = sql;
    const { connection, options } = this;

    const showWarnings = this.sequelize.dialect.options.showWarnings || options.showWarnings;

    const complete = this._logQuery(sql, debug, parameters);

    if (parameters) {
      debug('parameters(%j)', parameters);
    }

    let results;

    try {
      results = await connection.query(this.sql, parameters);
    } catch (error) {
      if (options.transaction && error.errno === ER_DEADLOCK) {
        // MariaDB automatically rolls-back transactions in the event of a deadlock.
        // However, we still initiate a manual rollback to ensure the connection gets released - see #13102.
        try {
          await options.transaction.rollback();
        } catch {
          // Ignore errors - since MariaDB automatically rolled back, we're
          // not that worried about this redundant rollback failing.
        }
      }

      error.sql = sql;
      error.parameters = parameters;
      throw this.formatError(error);
    } finally {
      complete();
    }

    if (showWarnings && results && results.warningStatus > 0) {
      await this.logWarnings(results);
    }

    return this.formatResults(results, await this.#getAutoIncrementIncrement(results));
  }

  async #getAutoIncrementIncrement({ affectedRows }) {
    const key = this.model?.modelDefinition.autoIncrementAttributeName;
    if (
      !(affectedRows > 1) ||
      this.instance ||
      !this.isInsertQuery() ||
      !key ||
      key !== this.model.primaryKeyAttribute
    ) {
      return 1n;
    }

    // Not cached: Galera changes it in open sessions when the size of the cluster changes
    const [{ increment }] = await new MariaDbQuery(this.connection, this.sequelize, {
      type: QueryTypes.SELECT,
      raw: true,
      logging: this.options.logging,
    }).run('SELECT @@auto_increment_increment AS increment');

    return BigInt(increment);
  }

  /**
   * High level function that handles the results of a query execution.
   *
   *
   * Example:
   *  query.formatResults([
   *    {
   *      id: 1,              // this is from the main table
   *      attr2: 'snafu',     // this is from the main table
   *      Tasks.id: 1,        // this is from the associated table
   *      Tasks.title: 'task' // this is from the associated table
   *    }
   *  ])
   *
   * @param {Array} data - The result of the query execution.
   * @param {bigint} increment - The difference between two generated keys.
   * @private
   */
  formatResults(data, increment = 1n) {
    let result = this.instance;

    if (this.isBulkUpdateQuery() || this.isDeleteQuery()) {
      return data.affectedRows;
    }

    if (this.isUpsertQuery()) {
      const definition = this.model?.modelDefinition;
      const key = definition?.autoIncrementAttributeName;
      const insertId = data[this.getInsertIdField()];
      if (
        result &&
        insertId &&
        insertId !== '0' &&
        definition?.primaryKeysAttributeNames.size === 1 &&
        definition.primaryKeysAttributeNames.has(key) &&
        String(result.getDataValue(key)) !== String(insertId)
      ) {
        result.set(key, insertId, { raw: true });
      }

      return [result, data.affectedRows === 1];
    }

    if (this.isInsertQuery(data)) {
      this.handleInsertQuery(data);

      if (!this.instance) {
        const modelDefinition = this.model?.modelDefinition;

        // handle bulkCreate AI primary key
        if (
          modelDefinition?.autoIncrementAttributeName &&
          modelDefinition?.autoIncrementAttributeName === this.model.primaryKeyAttribute
        ) {
          const startId = data[this.getInsertIdField()];
          result = Array.from({ length: data.affectedRows });
          const pkColumnName = modelDefinition.attributes.get(
            this.model.primaryKeyAttribute,
          ).columnName;
          for (let i = 0n; i < data.affectedRows; i++) {
            result[i] = { [pkColumnName]: startId + i * increment };
          }

          return [result, data.affectedRows];
        }

        return [data[this.getInsertIdField()], data.affectedRows];
      }
    }

    if (this.isSelectQuery()) {
      this.handleJsonSelectQuery(data);

      return this.handleSelectQuery(data);
    }

    if (this.isInsertQuery() || this.isUpdateQuery()) {
      return [result, data.affectedRows];
    }

    if (this.isCallQuery()) {
      return data[0];
    }

    if (this.isRawQuery()) {
      const meta = data.meta;

      return [data, meta];
    }

    if (this.isShowIndexesQuery()) {
      return this.handleShowIndexesQuery(data);
    }

    if (this.isShowConstraintsQuery()) {
      return data;
    }

    if (this.isDescribeQuery()) {
      result = {};

      for (const _result of data) {
        result[_result.Field] = {
          type: _result.Type.toLowerCase().startsWith('enum')
            ? _result.Type.replace(/^enum/i, 'ENUM')
            : _result.Type.toUpperCase(),
          allowNull: _result.Null === 'YES',
          defaultValue: _result.Default,
          primaryKey: _result.Key === 'PRI',
          autoIncrement:
            Object.hasOwn(_result, 'Extra') && _result.Extra.toLowerCase() === 'auto_increment',
          comment: _result.Comment ? _result.Comment : null,
        };

        // INVISIBLE can follow, and MySQL reports DEFAULT_GENERATED for columns with an expression as their default
        const generated = /\b(STORED|VIRTUAL) GENERATED\b/.exec(_result.Extra);
        if (generated) {
          result[_result.Field].generatedAs = { stored: generated[1] === 'STORED' };
        }
      }

      return result;
    }

    return result;
  }

  handleJsonSelectQuery(rows) {
    if (!this.model || !this.model.fieldRawAttributesMap) {
      return;
    }

    const meta = rows.meta;
    const tableName = this.model.table.tableName;
    const minifiedAliases = new Map(
      Array.from(this.options.aliasesMapping ?? [], ([alias, name]) => [name, alias]),
    );

    for (const field of Object.keys(this.model.fieldRawAttributesMap)) {
      const modelField = this.model.fieldRawAttributesMap[field];
      if (!(modelField.type instanceof DataTypes.JSON)) {
        continue;
      }

      const key = minifiedAliases.get(modelField.fieldName) ?? modelField.fieldName;

      const metaEntry =
        meta?.find(column => column.name() === key || column.name() === modelField.field) ??
        meta?.find(
          column => column.orgName() === modelField.field && column.orgTable() === tableName,
        );

      // JSON columns on MariaDB 10.5.2+ are already decoded by the driver
      if (metaEntry?.isDataTypeFormatJson()) {
        continue;
      }

      for (const row of rows) {
        if (row[key] && typeof row[key] === 'string') {
          row[key] = JSON.parse(row[key]);
        }
      }
    }
  }

  formatError(err) {
    switch (err.errno) {
      case ER_DUP_ENTRY: {
        const match = err.message.match(/Duplicate entry '([\S\s]*)' for key '?([^']*?)'?\s.*$/);

        let fields = {};
        let message = 'Validation error';
        const values = match ? match[1].split('-') : undefined;
        const fieldKey = match ? match[2] : undefined;
        const fieldVal = match ? match[1] : undefined;
        const uniqueKey =
          this.model &&
          this.model.getIndexes().find(index => index.unique && index.name === fieldKey);

        if (uniqueKey) {
          if (uniqueKey.msg) {
            message = uniqueKey.msg;
          }

          // The values of the key are joined with "-", which they can also contain themselves.
          // What remains after the values of the other columns is the value of the last column.
          const columnCount = uniqueKey.fields.length;
          if (values.length > columnCount) {
            values.push(values.splice(columnCount - 1).join('-'));
          }

          fields = Object.fromEntries(uniqueKey.fields.map((field, i) => [field, values[i]]));
        } else {
          fields[fieldKey] = fieldVal;
        }

        const errors = [];
        for (const [field, value] of Object.entries(fields)) {
          errors.push(
            new ValidationErrorItem(
              this.getUniqueConstraintErrorMessage(field),
              'unique violation', // ValidationErrorItem.Origins.DB,
              field,
              value,
              this.instance,
              'not_unique',
            ),
          );
        }

        return new UniqueConstraintError({ message, errors, cause: err, fields });
      }

      case ER_BAD_NULL_ERROR: {
        const error = new DatabaseError(err);

        const modelDefinition = this.model?.modelDefinition;
        const attributeName = modelDefinition?.autoIncrementAttributeName;
        if (attributeName && this.isInsertQuery()) {
          const columnName = modelDefinition.getColumnName(attributeName);
          if (err.sqlMessage === `Column '${columnName}' cannot be null`) {
            error.message = `Attribute "${attributeName}" of model "${this.model.name}" is declared with autoIncrement: true, but its column "${columnName}" is not AUTO_INCREMENT in the database. Add AUTO_INCREMENT to the column, or replace autoIncrement with a defaultValue that matches the default of the column.`;
          }
        }

        return error;
      }

      case ER_ROW_IS_REFERENCED:
      case ER_NO_REFERENCED_ROW: {
        // e.g. CONSTRAINT `example_constraint_name` FOREIGN KEY (`example_id`) REFERENCES `examples` (`id`)
        const match = err.message.match(
          /CONSTRAINT (["`])(.*)\1 FOREIGN KEY \(\1(.*)\1\) REFERENCES \1(.*)\1 \(\1(.*)\1\)/,
        );
        const quoteChar = match ? match[1] : '`';
        const fields = match
          ? match[3].split(new RegExp(`${quoteChar}, *${quoteChar}`))
          : undefined;

        return new ForeignKeyConstraintError({
          reltype: err.errno === ER_ROW_IS_REFERENCED ? 'parent' : 'child',
          table: match ? match[4] : undefined,
          fields,
          value:
            (fields && fields.length && this.instance && this.instance[fields[0]]) || undefined,
          index: match ? match[2] : undefined,
          cause: err,
        });
      }

      case ER_CANT_DROP_FIELD_OR_KEY: {
        const constraintMatch = err.sql.match(/(?:constraint|index) `(.+?)`/i);
        const constraint = constraintMatch ? constraintMatch[1] : undefined;
        const tableMatch = err.sql.match(/table `(.+?)`/i);
        const table = tableMatch ? tableMatch[1] : undefined;

        return new UnknownConstraintError({
          message: err.text,
          constraint,
          table,
          cause: err,
        });
      }

      default:
        return new DatabaseError(err);
    }
  }

  handleShowIndexesQuery(data) {
    let currItem;
    const result = [];

    for (const item of data) {
      if (!currItem || currItem.name !== item.Key_name) {
        currItem = {
          primary: item.Key_name === 'PRIMARY',
          fields: [],
          name: item.Key_name,
          tableName: item.Table,
          unique: item.Non_unique !== '1',
          type: item.Index_type,
        };
        result.push(currItem);
      }

      currItem.fields[item.Seq_in_index - 1] = {
        attribute: item.Column_name,
        length: item.Sub_part || undefined,
        order:
          item.Collation === 'A'
            ? 'ASC'
            : item.Collation === 'D'
              ? 'DESC'
              : // Not sorted
                item.Collation === null
                ? null
                : (() => {
                    throw new Error(`Unknown index collation ${inspect(item.Collation)}`);
                  })(),
      };
    }

    return result;
  }
}
