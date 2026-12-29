import { Sequelize } from '@sequelize/core';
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
