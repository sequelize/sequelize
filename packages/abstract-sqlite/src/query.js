import {
  AbstractQuery,
  DatabaseError,
  EmptyResultError,
  ForeignKeyConstraintError,
  TimeoutError,
  UniqueConstraintError,
  ValidationErrorItem,
} from '@sequelize/core';
import { isDeepStrictEqual } from 'node:util';

export class AbstractSqliteQuery extends AbstractQuery {
  getInsertIdField() {
    return 'lastID';
  }

  _collectModels(include, prefix) {
    const ret = {};

    if (include) {
      for (const _include of include) {
        let key;
        if (!prefix) {
          key = _include.as;
        } else {
          key = `${prefix}.${_include.as}`;
        }

        ret[key] = _include.model;

        if (_include.include) {
          Object.assign(ret, this._collectModels(_include.include, key));
        }
      }
    }

    return ret;
  }

  _handleQueryResponse(metaData, results) {
    if (this.isInsertQuery() || this.isUpdateQuery() || this.isUpsertQuery()) {
      if (this.instance && this.instance.dataValues) {
        // If we are creating an instance, and we get no rows, the create failed but did not throw.
        // This probably means a conflict happened and was ignored, to avoid breaking a transaction.
        if (this.isInsertQuery() && !this.isUpsertQuery() && results.length === 0) {
          throw new EmptyResultError();
        }

        if (Array.isArray(results) && results[0]) {
          for (const attributeOrColumnName of Object.keys(results[0])) {
            const modelDefinition = this.model.modelDefinition;
            const attribute = modelDefinition.columns.get(attributeOrColumnName);
            const updatedValue = this._parseDatabaseValue(
              results[0][attributeOrColumnName],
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
        this.instance || (results && ((this.options.plain && results[0]) || results)) || undefined,
        this.options.returning ? results.length : metaData.changes,
      ];
    }

    if (this.isBulkUpdateQuery()) {
      return this.options.returning ? this.handleSelectQuery(results) : metaData.changes;
    }

    if (this.isDeleteQuery()) {
      return metaData.changes;
    }

    if (this.isShowConstraintsQuery()) {
      return results;
    }

    if (this.isSelectQuery()) {
      return this.handleSelectQuery(results);
    }

    if (this.isShowOrDescribeQuery()) {
      return results;
    }

    if (this.sql.includes('PRAGMA INDEX_LIST')) {
      return this.handleShowIndexesQuery(results);
    }

    if (this.sql.includes('PRAGMA INDEX_INFO')) {
      return results;
    }

    if (this.sql.includes('PRAGMA TABLE_XINFO')) {
      // this is the sqlite way of getting the metadata of a table
      const result = {};

      let defaultValue;
      for (const _result of results) {
        // hidden columns of virtual tables
        if (_result.hidden === 1) {
          continue;
        }

        if (_result.dflt_value === null) {
          // Column schema omits any "DEFAULT ..."
          defaultValue = undefined;
        } else if (_result.dflt_value === 'NULL') {
          // Column schema is a "DEFAULT NULL"
          defaultValue = null;
        } else {
          defaultValue = _result.dflt_value;
        }

        result[_result.name] = {
          type: _result.type,
          allowNull: _result.notnull === 0,
          defaultValue,
          primaryKey: _result.pk !== 0,
        };

        // 2 is a virtual generated column, 3 a stored one. describeTable reads the expression.
        if (_result.hidden === 2 || _result.hidden === 3) {
          result[_result.name].generatedAs = { stored: _result.hidden === 3 };
        }

        if (result[_result.name].type === 'TINYINT(1)') {
          result[_result.name].defaultValue = { 0: false, 1: true }[
            result[_result.name].defaultValue
          ];
        }

        if (typeof result[_result.name].defaultValue === 'string') {
          result[_result.name].defaultValue = result[_result.name].defaultValue.replaceAll("'", '');
        }
      }

      return result;
    }

    if (this.isRawQuery()) {
      return [results, metaData];
    }

    return this.instance;
  }

  async run(sql, parameters) {
    this.sql = sql;
    const complete = this._logQuery(sql, this._debug, parameters);

    let response;
    try {
      response = await this._execute(sql, parameters);
    } catch (error) {
      error.sql = sql;
      throw this.formatError(error);
    }

    complete();

    return this._handleQueryResponse(response.metaData, response.rows);
  }

  formatError(err) {
    switch (this._getErrorCode(err)) {
      case 'SQLITE_CONSTRAINT_UNIQUE':
      case 'SQLITE_CONSTRAINT_PRIMARYKEY':
      case 'SQLITE_CONSTRAINT_TRIGGER':
      case 'SQLITE_CONSTRAINT_FOREIGNKEY':
      case 'SQLITE_CONSTRAINT': {
        if (err.message.includes('FOREIGN KEY constraint failed')) {
          return new ForeignKeyConstraintError({
            cause: err,
          });
        }

        let fields = [];

        // Sqlite pre 2.2 behavior - Error: SQLITE_CONSTRAINT: columns x, y are not unique
        let match = err.message.match(/columns (.*?) are/);
        if (match !== null && match.length >= 2) {
          fields = match[1].split(', ');
        } else {
          // Sqlite post 2.2 behavior - Error: SQLITE_CONSTRAINT: UNIQUE constraint failed: table.x, table.y
          match = err.message.match(/UNIQUE constraint failed: (.*)/);
          if (match !== null && match.length >= 2) {
            fields = match[1].split(', ').map(columnWithTable => columnWithTable.split('.')[1]);
          }
        }

        const errors = [];
        let message = 'Validation error';

        for (const field of fields) {
          errors.push(
            new ValidationErrorItem(
              this.getUniqueConstraintErrorMessage(field),
              'unique violation', // ValidationErrorItem.Origins.DB,
              field,
              this.instance && this.instance[field],
              this.instance,
              'not_unique',
            ),
          );
        }

        if (this.model) {
          for (const index of this.model.getIndexes()) {
            if (index.unique && isDeepStrictEqual(index.fields, fields) && index.msg) {
              message = index.msg;
              break;
            }
          }
        }

        return new UniqueConstraintError({ message, errors, cause: err, fields });
      }

      case 'SQLITE_BUSY':
        return new TimeoutError(err);

      default:
        return new DatabaseError(err);
    }
  }

  _getErrorCode(err) {
    return err.code;
  }

  async handleShowIndexesQuery(data) {
    // Sqlite returns indexes so the one that was defined last is returned first. Lets reverse that!
    return Promise.all(
      data.reverse().map(async item => {
        item.fields = [];
        item.primary = false;
        item.unique = Boolean(item.unique);
        item.constraintName = item.name;
        const columns = await this.run(`PRAGMA INDEX_INFO(\`${item.name}\`)`);
        for (const column of columns) {
          item.fields[column.seqno] = {
            attribute: column.name,
            length: undefined,
            order: undefined,
          };
        }

        return item;
      }),
    );
  }

  getDatabaseMethod() {
    if (
      this.isBulkUpdateQuery() ||
      this.isInsertQuery() ||
      this.isUpdateQuery() ||
      this.isUpsertQuery()
    ) {
      return this.options.returning ? 'all' : 'run';
    }

    if (
      this.isDeleteQuery() ||
      this.sql.toLowerCase().includes('CREATE TEMPORARY TABLE'.toLowerCase())
    ) {
      return 'run';
    }

    return 'all';
  }
}
