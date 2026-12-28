import { DataTypes, TableHints } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { expectsql, sequelize } from '../../support';

describe('Model.exists', () => {
  it('selects only a constant, even with a scoped projection and pagination', async () => {
    const User = sequelize.define(
      'User',
      { age: { type: DataTypes.INTEGER, columnName: 'years' } },
      {
        noPrimaryKey: true,
        defaultScope: {
          attributes: ['age'],
          order: [['age', 'DESC']],
          limit: 2,
          offset: 1,
          group: ['age'],
        },
      },
    );
    const query = sinon.stub(sequelize, 'queryRaw').resolves();
    try {
      await User.exists({ where: { age: 42 }, searchPath: 'tenant', benchmark: true });
    } finally {
      query.restore();
    }

    expect(query).to.have.been.calledOnce;
    expect(query.firstCall.args[1]).to.include({
      searchPath: 'tenant',
      benchmark: true,
      raw: true,
    });
    expectsql(query.firstCall.args[0], {
      default:
        'SELECT 1 AS result WHERE EXISTS (SELECT 1 FROM [Users] AS [User] WHERE [User].[years] = 42)',
      'db2 ibmi':
        'SELECT 1 AS result FROM SYSIBM.SYSDUMMY1 WHERE EXISTS (SELECT 1 FROM [Users] AS [User] WHERE [User].[years] = 42)',
      oracle:
        'SELECT 1 AS result FROM DUAL WHERE EXISTS (SELECT 1 FROM "Users" "User" WHERE "User"."years" = 42)',
    });
  });

  if (sequelize.dialect.supports.tableHints) {
    it('applies table hints to the table in the subquery', async () => {
      const User = sequelize.define('User');
      const query = sinon.stub(sequelize, 'queryRaw').resolves();
      try {
        await User.withSchema('tenant').exists({ tableHints: [TableHints.NOLOCK] });
      } finally {
        query.restore();
      }

      expectsql(query.firstCall.args[0], {
        mssql:
          'SELECT 1 AS result WHERE EXISTS (SELECT 1 FROM [tenant].[Users] AS [User] WITH (NOLOCK))',
      });
    });
  }
});
