import { Sequelize } from '@sequelize/core';
import { MsSqlDialect, MsSqlQuery } from '@sequelize/mssql';
import { expect } from 'chai';
import { TYPES } from 'tedious';

function createQuery(options: { useUnicodeStrings?: boolean } = {}): any {
  const sequelize = new Sequelize({ dialect: MsSqlDialect, ...options });

  return new MsSqlQuery({}, sequelize, { plain: false, raw: false });
}

describe('MsSqlQuery#getSQLTypeFromJsType', () => {
  const query = createQuery();

  it('should return correct parameter type', () => {
    expect(query.getSQLTypeFromJsType(2_147_483_647, TYPES)).to.eql({
      type: TYPES.Int,
      typeOptions: {},
      value: 2_147_483_647,
    });
    expect(query.getSQLTypeFromJsType(-2_147_483_648, TYPES)).to.eql({
      type: TYPES.Int,
      typeOptions: {},
      value: -2_147_483_648,
    });

    expect(query.getSQLTypeFromJsType(2_147_483_648, TYPES)).to.eql({
      type: TYPES.BigInt,
      typeOptions: {},
      value: 2_147_483_648,
    });
    expect(query.getSQLTypeFromJsType(-2_147_483_649, TYPES)).to.eql({
      type: TYPES.BigInt,
      typeOptions: {},
      value: -2_147_483_649,
    });

    expect(query.getSQLTypeFromJsType(2_147_483_647n, TYPES)).to.eql({
      type: TYPES.Int,
      typeOptions: {},
      value: 2_147_483_647,
    });
    expect(query.getSQLTypeFromJsType(-2_147_483_648n, TYPES)).to.eql({
      type: TYPES.Int,
      typeOptions: {},
      value: -2_147_483_648,
    });

    expect(query.getSQLTypeFromJsType(BigInt(Number.MAX_SAFE_INTEGER), TYPES)).to.eql({
      type: TYPES.BigInt,
      typeOptions: {},
      value: Number.MAX_SAFE_INTEGER,
    });
    expect(query.getSQLTypeFromJsType(BigInt(Number.MIN_SAFE_INTEGER), TYPES)).to.eql({
      type: TYPES.BigInt,
      typeOptions: {},
      value: Number.MIN_SAFE_INTEGER,
    });

    const overMaxSafe = BigInt(Number.MAX_SAFE_INTEGER) + 1n;
    expect(query.getSQLTypeFromJsType(overMaxSafe, TYPES)).to.eql({
      type: TYPES.VarChar,
      typeOptions: {},
      value: overMaxSafe.toString(),
    });
    const underMinSafe = BigInt(Number.MIN_SAFE_INTEGER) - 1n;
    expect(query.getSQLTypeFromJsType(underMinSafe, TYPES)).to.eql({
      type: TYPES.VarChar,
      typeOptions: {},
      value: underMinSafe.toString(),
    });

    const buffer = Buffer.from('abc');
    expect(query.getSQLTypeFromJsType(buffer, TYPES)).to.eql({
      type: TYPES.VarBinary,
      typeOptions: {},
      value: buffer,
    });
  });

  it('should return parameter type correct scale for float', () => {
    expect(query.getSQLTypeFromJsType(1.23, TYPES)).to.eql({
      type: TYPES.Numeric,
      typeOptions: { precision: 30, scale: 2 },
      value: 1.23,
    });
    expect(query.getSQLTypeFromJsType(0.300_000_000_000_000_04, TYPES)).to.eql({
      type: TYPES.Numeric,
      typeOptions: { precision: 30, scale: 17 },
      value: 0.300_000_000_000_000_04,
    });
    expect(query.getSQLTypeFromJsType(2.5e-15, TYPES)).to.eql({
      type: TYPES.Numeric,
      typeOptions: { precision: 30, scale: 16 },
      value: 2.5e-15,
    });
  });

  it('should bind strings as NVarChar by default', () => {
    expect(query.getSQLTypeFromJsType('foo', TYPES)).to.eql({
      type: TYPES.NVarChar,
      typeOptions: {},
      value: 'foo',
    });
  });

  it('should bind strings as VarChar when the dialect is configured to not use unicode strings', () => {
    const queryWithoutUnicode = createQuery({ useUnicodeStrings: false });

    expect(queryWithoutUnicode.getSQLTypeFromJsType('foo', TYPES)).to.eql({
      type: TYPES.VarChar,
      typeOptions: {},
      value: 'foo',
    });
  });
});
