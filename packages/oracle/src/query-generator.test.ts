import { DataTypes, Sequelize, fn } from '@sequelize/core';
import { OracleDialect } from '@sequelize/oracle';
import { expect } from 'chai';

describe('OracleQueryGenerator#deleteQuery', () => {
  it('can be called without options', () => {
    const { queryGenerator } = new Sequelize({ dialect: OracleDialect });

    // @ts-expect-error -- deleteQuery is not typed
    const sql = queryGenerator.deleteQuery('users', { id: 1 });

    expect(sql).to.equal('DELETE FROM "users" WHERE "id" = 1');
  });
});

describe('OracleQueryGenerator#bulkInsertQuery', () => {
  const date = new Date('2022-01-01T12:00:00Z');

  for (const { title, value, expectedSql, expectedBind, expectedBindDef } of [
    {
      title: 'binds DATEONLY values as text',
      value: '2022-01-01',
      expectedSql: `INSERT INTO "events" ("day") VALUES (TO_DATE(:1, 'YYYY-MM-DD'))`,
      expectedBind: '2022-01-01',
      expectedBindDef: { type: 'DB_TYPE_VARCHAR', maxSize: 10, dir: 'BIND_IN' },
    },
    {
      title: 'binds a Date in a function as a timestamp in DATEONLY columns',
      value: fn('TRUNC', date),
      expectedSql: 'INSERT INTO "events" ("day") VALUES (TRUNC(:1))',
      expectedBind: date,
      expectedBindDef: { type: 'DB_TYPE_TIMESTAMP_LTZ', dir: 'BIND_IN' },
    },
  ]) {
    it(title, () => {
      const { dialect, queryGenerator } = new Sequelize({ dialect: OracleDialect });
      const type = new DataTypes.DATEONLY().toDialectDataType(dialect);
      const options: Record<string, unknown> = {};

      const query = queryGenerator.bulkInsertQuery(
        'events',
        [{ day: value }, { day: null }],
        options,
        {
          day: { type } as any,
        },
      );

      expect(query).to.equal(expectedSql);
      expect(options.bind).to.deep.equal([[expectedBind], [null]]);
      expect(options.inbindAttributes).to.deep.equal({ day: expectedBindDef });
    });
  }

  it('supports columns with the name of an Object.prototype property', () => {
    const { dialect, queryGenerator } = new Sequelize({ dialect: OracleDialect });
    const type = new DataTypes.DATEONLY().toDialectDataType(dialect);
    const options: Record<string, unknown> = {};

    queryGenerator.bulkInsertQuery('events', [{ constructor: '2022-01-01' }], options, {
      constructor: { type } as any,
    });

    expect(options.inbindAttributes).to.deep.equal({
      constructor: { type: 'DB_TYPE_VARCHAR', maxSize: 10, dir: 'BIND_IN' },
    });
  });
});

describe('OracleQueryGenerator#quoteIdentifier', () => {
  it('only omits the quotes of valid identifiers with quoteIdentifiers: false', () => {
    const { queryGenerator } = new Sequelize({ dialect: OracleDialect, quoteIdentifiers: false });

    expect(queryGenerator.quoteIdentifier('userName_1')).to.equal('userName_1');
    expect(queryGenerator.quoteIdentifier('_0')).to.equal('"_0"');
    expect(queryGenerator.quoteIdentifier('1st')).to.equal('"1st"');
    expect(queryGenerator.quoteIdentifier('user name')).to.equal('"user name"');
    expect(queryGenerator.quoteIdentifier('table')).to.equal('"table"');
  });
});
