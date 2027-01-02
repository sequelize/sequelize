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

  // NVARCHAR2(length) counts characters, node-oracledb maxSize counts
  // bytes: the bind must fit the longest value the column can hold
  // (4 bytes per character in UTF-8), or a fitting multi-byte value
  // such as 200 times 'é' in a STRING column fails with NJS-058.
  it('sizes STRING binds in bytes, not characters', () => {
    const { dialect, queryGenerator } = new Sequelize({ dialect: OracleDialect });

    for (const { dataType, expectedBindDef } of [
      {
        dataType: new DataTypes.STRING(),
        expectedBindDef: { type: 'DB_TYPE_VARCHAR', maxSize: 255 * 4, dir: 'BIND_IN' },
      },
      {
        dataType: new DataTypes.STRING(10),
        expectedBindDef: { type: 'DB_TYPE_VARCHAR', maxSize: 10 * 4, dir: 'BIND_IN' },
      },
      {
        // RAW(length) already counts bytes.
        dataType: new DataTypes.STRING({ length: 10, binary: true }),
        expectedBindDef: { type: 'DB_TYPE_RAW', maxSize: 10, dir: 'BIND_IN' },
      },
    ]) {
      const type = dataType.toDialectDataType(dialect);
      const options: Record<string, unknown> = {};

      queryGenerator.bulkInsertQuery('users', [{ name: 'é'.repeat(200) }], options, {
        name: { type } as any,
      });

      expect(options.inbindAttributes).to.deep.equal({ name: expectedBindDef });
    }
  });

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
