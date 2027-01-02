// Copyright (c) 2025, Oracle and/or its affiliates. All rights reserved

import type { AbstractDialect, BindParamOptions } from '@sequelize/core';
import type { AcceptedDate } from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/data-types.js';
import * as BaseTypes from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/data-types.js';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import type { OracledbConstants } from './bind-definition.js';
import { ORACLEDB_CONSTANTS } from './bind-definition.js';

dayjs.extend(utc);

export class STRING extends BaseTypes.STRING {
  protected _checkOptionSupport(dialect: AbstractDialect) {
    super._checkOptionSupport(dialect);

    const length = this.options.length ?? 255;

    if (length > 4000 || (this.options.binary && length > 2000)) {
      dialect.warnDataTypeIssue(
        `Oracle supports length up to 32764 bytes or characters; Be sure that your administrator has extended the MAX_STRING_SIZE parameter. Check https://docs.oracle.com/pls/topic/lookup?ctx=dblatest&id=GUID-7B72E154-677A-4342-A1EA-C74C1EA928E6`,
      );
    }
  }

  toSql() {
    if (!this.options.binary) {
      return `NVARCHAR2(${this.options.length ?? 255})`;
    }

    return `RAW(${this.options.length ?? 255})`;
  }

  _getBindDef(oracledb: OracledbConstants) {
    if (this.options.binary) {
      return { type: oracledb.DB_TYPE_RAW, maxSize: this.options.length || 255 };
    }

    // NVARCHAR2(length) counts characters, but node-oracledb counts
    // maxSize in bytes. A character needs up to 4 bytes in UTF-8, so
    // size the bind for the longest value the column can hold;
    // otherwise a fitting multi-byte value fails with NJS-016/NJS-058
    // (on create, after the row was already inserted).
    return { type: oracledb.DB_TYPE_VARCHAR, maxSize: (this.options.length || 255) * 4 };
  }
}

export class BOOLEAN extends BaseTypes.BOOLEAN {
  toSql() {
    return 'CHAR(1)';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_CHAR, maxSize: 1 };
  }

  escape(value: boolean): string {
    return value ? '1' : '0';
  }

  toBindableValue(value: boolean): unknown {
    return value === true ? '1' : value === false ? '0' : value;
  }

  parseDatabaseValue(value: unknown): boolean {
    if (value === '1' || value === 'true') {
      return true;
    }

    return false;
  }
}

export class UUID extends BaseTypes.UUID {
  toSql() {
    return 'VARCHAR2(36)';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_VARCHAR, maxSize: 36 };
  }
}

export class NOW extends BaseTypes.NOW {
  toSql(): string {
    return 'SYSDATE';
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  toBindableValue(value: never): unknown {
    return 'SYSDATE';
  }
}

export class ENUM<Member extends string> extends BaseTypes.ENUM<Member> {
  toSql() {
    return 'VARCHAR2(512)';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_VARCHAR, maxSize: 512 };
  }
}

export class TEXT extends BaseTypes.TEXT {
  toSql() {
    return 'CLOB';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_CLOB };
  }
}

export class CHAR extends BaseTypes.CHAR {
  protected _checkOptionSupport(dialect: AbstractDialect) {
    super._checkOptionSupport(dialect);
    if (this.options.binary) {
      dialect.warnDataTypeIssue('Oracle CHAR.BINARY datatype is not of Fixed Length.');
    }
  }

  toSql() {
    if (this.options.binary) {
      return `RAW(${this.options.length ?? 255})`;
    }

    return super.toSql();
  }

  _getBindDef(oracledb: OracledbConstants) {
    if (this.options.binary) {
      return { type: oracledb.DB_TYPE_RAW, maxSize: this.options.length };
    }

    return { type: oracledb.DB_TYPE_CHAR, maxSize: this.options.length };
  }
}

export class DATE extends BaseTypes.DATE {
  toSql() {
    return 'TIMESTAMP WITH LOCAL TIME ZONE';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_TIMESTAMP_LTZ };
  }

  escape(value: AcceptedDate): string {
    const dialect = this._getDialect();
    const date = this.toBindableValue(value);
    const format = dialect.escapeString('YYYY-MM-DD HH24:MI:SS.FFTZH:TZM');

    return `TO_TIMESTAMP_TZ(${dialect.escapeString(date)}, ${format})`;
  }

  /**
   * Uses native temporal binds instead of the inline TO_TIMESTAMP_TZ wrapper.
   *
   * @override
   */
  getBindParamSql(value: AcceptedDate, options: BindParamOptions): string {
    return options.bindParam({
      ...this._getBindDef(ORACLEDB_CONSTANTS),
      val: this._sanitize(value),
    });
  }

  _sanitize(value: any) {
    return new Date(value);
  }
}

type AcceptedNumber = number | bigint | boolean | string | null;

export class DECIMAL extends BaseTypes.DECIMAL {
  toSql() {
    let result: string = 'NUMBER';
    if (!this.options.precision) {
      return result;
    }

    result += `(${this.options.precision}`;

    if (this.options.scale) {
      result += `, ${this.options.scale}`;
    }

    result += ')';

    return result;
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_NUMBER };
  }

  // Oracle treats DECIMAL as NUMBER(precision, scale).
  sanitize(value: AcceptedNumber): AcceptedNumber {
    if (typeof value === 'bigint') {
      return value.toString();
    }

    return value;
  }
}

export class TINYINT extends BaseTypes.TINYINT {
  toSql() {
    return 'NUMBER(3)';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_NUMBER };
  }
}

export class SMALLINT extends BaseTypes.SMALLINT {
  toSql() {
    if (this.options.length) {
      return `NUMBER(${this.options.length},0)`;
    }

    return 'SMALLINT';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_NUMBER };
  }
}

export class MEDIUMINT extends BaseTypes.MEDIUMINT {
  toSql() {
    return 'NUMBER(8)';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_NUMBER };
  }
}

export class INTEGER extends BaseTypes.INTEGER {
  toSql(): string {
    if (this.options.length) {
      return `NUMBER(${this.options.length},0)`;
    }

    return 'INTEGER';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_NUMBER };
  }
}

/**
 * @deprecated use FLOAT.
 */
export class REAL extends BaseTypes.REAL {
  toSql() {
    return 'BINARY_DOUBLE';
  }

  // https://www.oracle.com/pls/topic/lookup?ctx=dblatest&id=GUID-0BA2E065-8006-426C-A3CB-1F6B0C8F283C
  toBindableValue(value: AcceptedNumber): string | number {
    // Like the parent implementation, always validate the value, as escape() inserts it in the query as-is
    this.validate(value);

    if (value === Number.POSITIVE_INFINITY) {
      return 'inf';
    }

    if (value === Number.NEGATIVE_INFINITY) {
      return '-inf';
    }

    return value as string | number;
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_BINARY_DOUBLE };
  }
}

export class BIGINT extends BaseTypes.BIGINT {
  protected _checkOptionSupport(dialect: AbstractDialect) {
    super._checkOptionSupport(dialect);
    if (this.options.length || this.options.zerofill) {
      dialect.warnDataTypeIssue(`${dialect.name} does not support BIGINT with options.`);
      delete this.options.length;
      this.options.zerofill = undefined;
    }
  }

  toSql(): string {
    return 'NUMBER(19, 0)';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_NUMBER };
  }
}

export class FLOAT extends BaseTypes.FLOAT {
  toSql() {
    return 'BINARY_FLOAT';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_BINARY_FLOAT };
  }
}

export class BLOB extends BaseTypes.BLOB {
  toSql(): string {
    return 'BLOB';
  }
  // check for hexify

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_BLOB };
  }
}

function jsonToBindableValue(value: any, dialect: AbstractDialect): string {
  if (value === null) {
    const isExplicit = dialect.sequelize.options.nullJsonStringification === 'explicit';
    if (isExplicit) {
      throw new Error(
        `Attempted to insert the JavaScript null into a JSON column, but the "nullJsonStringification" option is set to "explicit", so Sequelize cannot decide whether to use the SQL NULL or the JSON 'null'. Use the SQL_NULL or JSON_NULL variable instead, or set the option to a different value. See https://sequelize.org/docs/v7/querying/json/ for details.`,
      );
    }
  }

  return typeof value === 'string' ? value : globalThis.JSON.stringify(value);
}

export class JSON extends BaseTypes.JSON {
  toSql(): string {
    return 'BLOB';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_BLOB };
  }

  toBindableValue(value: any): string {
    return jsonToBindableValue(value, this._getDialect());
  }

  getBindParamSql(value: any, options: BindParamOptions): any {
    return options.bindParam(Buffer.from(globalThis.JSON.stringify(value)));
  }
}

export class JsonPathExtractionResult extends BaseTypes.JsonPathExtractionResult {
  toBindableValue(value: any): string {
    return jsonToBindableValue(value, this._getDialect());
  }
}

export class DOUBLE extends BaseTypes.DOUBLE {
  protected getNumberSqlTypeName(): string {
    return 'DOUBLE PRECISION';
  }

  protected _checkOptionSupport(dialect: AbstractDialect): void {
    super._checkOptionSupport(dialect);

    if (this.options.zerofill) {
      dialect.warnDataTypeIssue(
        `${dialect.name}: ${this.getDataTypeId} doesn't support zerofill option.`,
      );
    }
  }

  toSql(): string {
    return 'BINARY_DOUBLE';
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_BINARY_DOUBLE };
  }
}

export class DATEONLY extends BaseTypes.DATEONLY {
  escape(value: AcceptedDate): string {
    const dialect = this._getDialect();
    const date = this.toBindableValue(value).replaceAll('-', '/');
    const format = dialect.escapeString('YYYY/MM/DD');

    return `TO_DATE(${dialect.escapeString(date)}, ${format})`;
  }

  parseDatabaseValue(value: any) {
    if (value instanceof Date) {
      return dayjs(value).format('YYYY-MM-DD');
    }

    if (value) {
      return dayjs.utc(value).format('YYYY-MM-DD');
    }

    return value;
  }

  _getBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_DATE };
  }

  _getInBindDef(oracledb: OracledbConstants) {
    return { type: oracledb.DB_TYPE_VARCHAR, maxSize: 10 };
  }

  /**
   * Binds the calendar day as text: node-oracledb writes a JS Date in local time,
   * and not every day has a local midnight.
   *
   * @override
   */
  getBindParamSql(value: AcceptedDate, options: BindParamOptions): string {
    return this._wrapBindParam(options.bindParam(this.toBindableValue(value)));
  }

  _wrapBindParam(bindParam: string): string {
    return `TO_DATE(${bindParam}, ${this._getDialect().escapeString('YYYY-MM-DD')})`;
  }
}
