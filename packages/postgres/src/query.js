import {
  AbstractQuery,
  DatabaseError,
  EmptyResultError,
  ExclusionConstraintError,
  ForeignKeyConstraintError,
  QueryTypes,
  UniqueConstraintError,
  UnknownConstraintError,
  ValidationErrorItem,
} from '@sequelize/core';
import { makeBufferFromTypedArray } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/buffer.js';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import { pojo } from '@sequelize/utils';
import { isDeepStrictEqual } from 'node:util';

const debug = logger.debugContext('sql:pg');

function zipFields(columnList, valueList) {
  const values = valueList.split(', ');

  return Object.fromEntries(columnList.split(', ').map((column, i) => [column, values[i]]));
}

/**
 * Parses the SQL expression of a column default, as returned by `information_schema.columns`.
 *
 * @param {string} expression
 * @returns {string | null} The value of the default if it is NULL or a string literal, its SQL without quotes otherwise.
 */
function parseDefaultValue(expression) {
  if (/^NULL(?:::|$)/.test(expression)) {
    return null;
  }

  const literal = /^'((?:[^']|'')*)'(?:::|$)/.exec(expression);
  if (literal) {
    return literal[1].replaceAll("''", "'");
  }

  const unquoted = expression.replaceAll("'", '');
  const [value, type] = unquoted.split('::');

  return type === undefined || type.toLowerCase() === 'regclass)' ? unquoted : value;
}

// pg-native sends every parameter as text, which corrupts binary values: https://github.com/brianc/node-libpq/issues/113
function toNativeParameter(value) {
  return ArrayBuffer.isView(value)
    ? `\\x${makeBufferFromTypedArray(value).toString('hex')}`
    : value;
}

export class PostgresQuery extends AbstractQuery {
  async run(sql, parameters) {
    const { connection } = this;

    if (this.options.searchPath) {
      sql = this.sequelize.queryGenerator.setSearchPath(this.options.searchPath) + sql;
    }

    this.sql = sql;

    const query = new Promise((resolve, reject) => {
      if (parameters && parameters.length > 0) {
        const driverParameters = this.sequelize.dialect.options.native
          ? parameters.map(toNativeParameter)
          : parameters;

        connection.query(sql, driverParameters, (error, result) => {
          error ? reject(error) : resolve(result);
        });
      } else {
        connection.query(sql, (error, result) => (error ? reject(error) : resolve(result)));
      }
    });

    const complete = this._logQuery(sql, debug, parameters);

    let queryResult;

    try {
      queryResult = await query;
    } catch (error) {
      // set the client so that it will be reaped if the connection resets while executing
      if (
        error.code === 'ECONNRESET' ||
        // https://github.com/sequelize/sequelize/pull/14090
        // pg-native throws custom exception or libpq formatted errors
        /Unable to set non-blocking to true/i.test(error) ||
        /SSL SYSCALL error: EOF detected/i.test(error) ||
        /Local: Authentication failure/i.test(error) ||
        // https://github.com/sequelize/sequelize/pull/15144
        error.message === 'Query read timeout'
      ) {
        connection._invalid = true;
      }

      error.sql = sql;
      error.parameters = parameters;
      throw this.formatError(error);
    }

    complete();

    const rows = Array.isArray(queryResult)
      ? queryResult.reduce((allRows, r) => allRows.concat(r.rows || []), [])
      : queryResult.rows;
    const rowCount = Array.isArray(queryResult)
      ? queryResult.reduce(
          (count, r) => (Number.isFinite(r.rowCount) ? count + r.rowCount : count),
          0,
        )
      : queryResult.rowCount || 0;

    const isTableNameQuery = sql.startsWith('SELECT table_name FROM information_schema.tables');
    const isRelNameQuery = sql.startsWith('SELECT relname FROM pg_class WHERE oid IN');

    if (isRelNameQuery) {
      return rows.map(row => ({
        name: row.relname,
        tableName: row.relname.split('_')[0],
      }));
    }

    if (isTableNameQuery) {
      return rows.map(row => Object.values(row));
    }

    if (rows[0] && rows[0].sequelize_caught_exception !== undefined) {
      if (rows[0].sequelize_caught_exception !== null) {
        throw this.formatError({
          sql,
          parameters,
          code: '23505',
          detail: rows[0].sequelize_caught_exception,
        });
      }

      for (const row of rows) {
        delete row.sequelize_caught_exception;
      }
    }

    if (this.isShowIndexesQuery()) {
      for (const row of rows) {
        let attributes;
        if (/include \(([^]*)\)/gi.test(row.definition)) {
          attributes = /on .*? (?:using .*?\s)?\(([^]*)\) include \(([^]*)\)/gi
            .exec(row.definition)[1]
            .split(',');
        } else {
          attributes = /on .*? (?:using .*?\s)?\(([^]*)\)/gi.exec(row.definition)[1].split(',');
        }

        // Map column index in table to column name
        const columnNames = this.sequelize.queryGenerator.fromArray(row.column_names);
        const columns = Object.fromEntries(
          row.column_indexes.map((columnIndex, i) => [columnIndex, columnNames[i]]),
        );
        delete row.column_indexes;
        delete row.column_names;

        let field;
        let attribute;

        // Indkey is the order of attributes in the index, specified by a string of attribute indexes
        row.fields = row.index_fields
          .map((indKey, index) => {
            field = columns[indKey];
            // for functional indices indKey = 0
            if (!field) {
              return null;
            }

            attribute = attributes[index];

            return {
              attribute: field,
              collate: /COLLATE "(.*?)"/.test(attribute)
                ? /COLLATE "(.*?)"/.exec(attribute)[1]
                : undefined,
              order: attribute.includes('DESC')
                ? 'DESC'
                : attribute.includes('ASC')
                  ? 'ASC'
                  : undefined,
              length: undefined,
            };
          })
          .filter(n => n !== null);

        row.includes = row.include_fields
          .map(indKey => {
            field = columns[indKey];
            // for functional indices indKey = 0
            if (!field) {
              return null;
            }

            return field;
          })
          .filter(n => n !== null);
        delete row.columns;
        delete row.definition;
        delete row.index_fields;
        delete row.include_fields;
      }

      return rows;
    }

    if (this.isSelectQuery()) {
      let result = rows;
      // Postgres will treat tables as case-insensitive, so fix the case
      // of the returned values to match attributes
      // TODO [>7]: remove this.sequelize.options.quoteIdentifiers === false
      if (this.options.raw === false && this.sequelize.options.quoteIdentifiers === false) {
        const attrsMap = pojo();

        for (const attrName of this.model.modelDefinition.attributes.keys()) {
          attrsMap[attrName.toLowerCase()] = attrName;
        }

        result = rows.map(row => {
          return Object.fromEntries(
            Object.entries(row).map(([key, value]) => [attrsMap[key] ?? key, value]),
          );
        });
      }

      return this.handleSelectQuery(result);
    }

    if (QueryTypes.DESCRIBE === this.options.type) {
      const result = {};

      for (const row of rows) {
        result[row.Field] = {
          type: row.Type.toUpperCase(),
          allowNull: row.Null === 'YES',
          defaultValue: row.Default,
          comment: row.Comment,
          special: row.special ? this.sequelize.queryGenerator.fromArray(row.special) : [],
          primaryKey: row.Constraint === 'PRIMARY KEY',
        };

        if (result[row.Field].type === 'BOOLEAN') {
          result[row.Field].defaultValue = { false: false, true: true }[
            result[row.Field].defaultValue
          ];

          if (result[row.Field].defaultValue === undefined) {
            result[row.Field].defaultValue = null;
          }
        }

        if (typeof result[row.Field].defaultValue === 'string') {
          result[row.Field].defaultValue = parseDefaultValue(result[row.Field].defaultValue);
        }
      }

      return result;
    }

    if (this.isShowOrDescribeQuery()) {
      return rows;
    }

    if (QueryTypes.BULKUPDATE === this.options.type) {
      if (!this.options.returning) {
        return Number.parseInt(rowCount, 10);
      }

      return this.handleSelectQuery(rows);
    }

    if (this.isDeleteQuery()) {
      return Number.parseInt(rowCount, 10);
    }

    if (this.isInsertQuery() || this.isUpdateQuery() || this.isUpsertQuery()) {
      if (this.instance && this.instance.dataValues) {
        // If we are creating an instance, and we get no rows, the create failed but did not throw.
        // This probably means a conflict happened and was ignored, to avoid breaking a transaction.
        if (this.isInsertQuery() && !this.isUpsertQuery() && rowCount === 0) {
          throw new EmptyResultError();
        }

        if (Array.isArray(rows) && rows[0]) {
          for (const attributeOrColumnName of Object.keys(rows[0])) {
            const modelDefinition = this.model.modelDefinition;
            const attribute = modelDefinition.columns.get(attributeOrColumnName);
            const updatedValue = this._parseDatabaseValue(
              rows[0][attributeOrColumnName],
              attribute?.type,
            );

            this.instance.set(attribute?.attributeName ?? attributeOrColumnName, updatedValue, {
              raw: true,
              comesFromDatabase: true,
            });
          }
        }
      }

      if (this.isUpsertQuery()) {
        return [this.instance, null];
      }

      return [
        this.instance || (rows && ((this.options.plain && rows[0]) || rows)) || undefined,
        rowCount,
      ];
    }

    if (this.isShowConstraintsQuery()) {
      return rows;
    }

    if (this.isRawQuery()) {
      return [rows, queryResult];
    }

    return rows;
  }

  formatError(err) {
    let match;
    let table;
    let index;
    let fields;
    let errors;
    let message;

    const code = err.code || err.sqlState;
    const errMessage = err.message || err.messagePrimary;
    const errDetail = err.detail || err.messageDetail;

    switch (code) {
      // postgres 18 reports RESTRICT violations as 23001 (restrict_violation) instead of 23503
      case '23001':
      case '23503':
        index = errMessage.match(
          /violates (?:RESTRICT setting of )?foreign key constraint "(.+?)"/,
        );
        index = index ? index[1] : undefined;
        table = errMessage.match(/on table "(.+?)"/);
        table = table ? table[1] : undefined;

        return new ForeignKeyConstraintError({
          message: errMessage,
          fields: null,
          index,
          table,
          cause: err,
        });
      case '23505':
        // there are multiple different formats of error messages for this error code
        // this regex should check at least two
        if (errDetail && (match = errDetail.replaceAll('"', '').match(/Key \((.*?)\)=\((.*?)\)/))) {
          fields = zipFields(match[1], match[2]);
          errors = [];
          message = 'Validation error';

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

          if (this.model) {
            for (const index of this.model.getIndexes()) {
              if (
                index.unique &&
                isDeepStrictEqual(index.fields, Object.keys(fields)) &&
                index.msg
              ) {
                message = index.msg;
                break;
              }
            }
          }

          return new UniqueConstraintError({ message, errors, cause: err, fields });
        }

        return new UniqueConstraintError({
          message: errMessage,
          cause: err,
        });

      case '23P01':
        match = errDetail.match(/Key \((.*?)\)=\((.*?)\)/);

        if (match) {
          fields = zipFields(match[1], match[2]);
        }

        message = 'Exclusion constraint error';

        return new ExclusionConstraintError({
          message,
          constraint: err.constraint,
          fields,
          table: err.table,
          cause: err,
        });

      case '42704':
        if (err.sql && /(constraint|index)/gi.test(err.sql)) {
          message = 'Unknown constraint error';
          index = errMessage.match(/(?:constraint|index) "(.+?)"/i);
          index = index ? index[1] : undefined;
          table = errMessage.match(/relation "(.+?)"/i);
          table = table ? table[1] : undefined;

          throw new UnknownConstraintError({
            message,
            constraint: index,
            fields,
            table,
            cause: err,
          });
        }

      // falls through
      default:
        return new DatabaseError(err);
    }
  }

  getInsertIdField() {
    return 'id';
  }
}
