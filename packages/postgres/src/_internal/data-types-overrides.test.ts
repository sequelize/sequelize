import { DataTypes, Sequelize } from '@sequelize/core';
import { PostgresDialect } from '@sequelize/postgres';
import { expect } from 'chai';

describe('DATE#parseDatabaseValue', () => {
  const { dialect } = new Sequelize({ dialect: PostgresDialect });
  const type = DataTypes.DATE(3).toDialectDataType(dialect);

  it('parses a UTC offset with seconds', () => {
    expect(type.parseDatabaseValue('1950-07-01 11:15:30.123-00:44:30')).to.deep.equal(
      new Date('1950-07-01T12:00:00.123Z'),
    );
    expect(type.parseDatabaseValue('1885-03-04 10:27:17.123+05:21:10')).to.deep.equal(
      new Date('1885-03-04T05:06:07.123Z'),
    );
    expect(type.parseDatabaseValue('0050-03-04 05:15:28.123+00:09:21')).to.deep.equal(
      new Date('0050-03-04T05:06:07.123Z'),
    );
  });

  it('does not accept more than 59 offset seconds', () => {
    expect(
      Number.isNaN((type.parseDatabaseValue('2022-07-01 12:00:00+00:00:99') as Date).getTime()),
    ).to.equal(true);
  });

  it('parses a UTC offset without seconds', () => {
    expect(type.parseDatabaseValue('2022-07-01 08:00:00.123-04')).to.deep.equal(
      new Date('2022-07-01T12:00:00.123Z'),
    );
    expect(type.parseDatabaseValue('2022-07-01 17:30:00.123+05:30')).to.deep.equal(
      new Date('2022-07-01T12:00:00.123Z'),
    );
  });
});
