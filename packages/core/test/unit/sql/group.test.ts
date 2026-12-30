import type { TableName } from '@sequelize/core';
import { DataTypes, sql } from '@sequelize/core';
import type { SqlExpectations } from '../../support.js';
import { beforeAll2, expectsql, sequelize } from '../../support.js';

const queryGenerator = sequelize.dialect.queryGenerator;

type SelectQueryOptions = NonNullable<Parameters<typeof queryGenerator.selectQuery>[1]> & {
  table?: TableName;
};

describe('QueryGenerator#selectQuery with "group"', () => {
  function expectSelect(options: SelectQueryOptions, expectation: SqlExpectations) {
    const model = options.model;

    return expectsql(
      queryGenerator.selectQuery((options.table || model?.table)!, options, options.model),
      expectation,
    );
  }

  const vars = beforeAll2(() => {
    const User = sequelize.define('User', {
      name: {
        type: DataTypes.STRING,
        field: 'name',
        allowNull: false,
      },
    });

    return { User };
  });

  it('supports simple GROUP BY', () => {
    const { User } = vars;

    expectSelect(
      {
        model: User,
        group: ['name'],
      },
      {
        default: 'SELECT * FROM `Users` AS `User` GROUP BY `name`;',
        postgres: 'SELECT * FROM "Users" AS "User" GROUP BY "name";',
        db2: 'SELECT * FROM "Users" AS "User" GROUP BY "name";',
        ibmi: 'SELECT * FROM "Users" AS "User" GROUP BY "name"',
        mssql: 'SELECT * FROM [Users] AS [User] GROUP BY [name];',
        snowflake: 'SELECT * FROM "Users" AS "User" GROUP BY "name";',
        oracle: `SELECT * FROM "Users" "User" GROUP BY "name";`,
      },
    );
  });

  it('supports a single column as a string', () => {
    const { User } = vars;

    expectSelect(
      {
        model: User,
        group: 'name',
      },
      {
        default: 'SELECT * FROM [Users] AS [User] GROUP BY [name];',
        oracle: 'SELECT * FROM "Users" "User" GROUP BY "name";',
      },
    );
  });

  it('supports mixing functions and column names', () => {
    const { User } = vars;

    expectSelect(
      {
        model: User,
        group: [sql.fn('YEAR', sql.col('createdAt')), 'title'],
      },
      {
        default: 'SELECT * FROM [Users] AS [User] GROUP BY YEAR([createdAt]), [title];',
        oracle: 'SELECT * FROM "Users" "User" GROUP BY YEAR("createdAt"), "title";',
      },
    );
  });

  it('supports GROUP BY without a model, and adds it before ORDER BY', () => {
    expectSelect(
      {
        table: 'myTable',
        group: ['name'],
        order: [['id', 'DESC']],
      },
      {
        default: 'SELECT * FROM [myTable] GROUP BY [name] ORDER BY [id] DESC;',
      },
    );
  });

  it('does not add GROUP BY if it is empty', () => {
    const { User } = vars;

    expectSelect(
      {
        model: User,
        group: [],
      },
      {
        default: 'SELECT * FROM `Users` AS `User`;',
        postgres: 'SELECT * FROM "Users" AS "User";',
        db2: 'SELECT * FROM "Users" AS "User";',
        ibmi: 'SELECT * FROM "Users" AS "User"',
        mssql: 'SELECT * FROM [Users] AS [User];',
        snowflake: 'SELECT * FROM "Users" AS "User";',
        oracle: `SELECT * FROM "Users" "User";`,
      },
    );
  });
});
