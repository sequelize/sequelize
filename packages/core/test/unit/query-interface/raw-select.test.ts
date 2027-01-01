import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, createSequelizeInstance, expectsql, sequelize } from '../../support.js';

describe('QueryInterface#rawSelect', () => {
  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'User',
      {
        firstName: DataTypes.STRING,
      },
      { timestamps: false },
    );

    return { User };
  });

  afterEach(() => {
    sinon.restore();
  });

  // you'll find more replacement tests in query-generator tests
  it('does not parse user-provided data as replacements', async () => {
    const { User } = vars;
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.rawSelect(
      User.table,
      {
        // @ts-expect-error -- we'll fix the typings when we migrate query-generator to TypeScript
        attributes: ['id'],
        where: {
          username: 'some :data',
        },
        replacements: {
          data: "OR ' = ",
        },
      },
      'id',
      User,
    );

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: `SELECT [id] FROM [Users] AS [User] WHERE [User].[username] = 'some :data';`,
      mssql: `SELECT [id] FROM [Users] AS [User] WHERE [User].[username] = N'some :data';`,
      oracle: `SELECT "id" FROM "Users" "User" WHERE "User"."username" = 'some :data';`,
    });
  });

  it('uses the minifyAliases option of the Sequelize instance', async () => {
    const localSequelize = createSequelizeInstance({ minifyAliases: true });
    const User = localSequelize.define('User', {}, { timestamps: false });
    const stub = sinon.stub(localSequelize, 'queryRaw').resolves([[], undefined]);

    await User.count();
    await User.count({ minifyAliases: false });

    expectsql(stub.firstCall.args[0], {
      default: 'SELECT count(*) AS [_0] FROM [Users] AS [User];',
      oracle: 'SELECT count(*) AS "_0" FROM "Users" "User";',
    });
    expectsql(stub.secondCall.args[0], {
      default: 'SELECT count(*) AS [count] FROM [Users] AS [User];',
      oracle: 'SELECT count(*) AS "count" FROM "Users" "User";',
    });
  });
});
