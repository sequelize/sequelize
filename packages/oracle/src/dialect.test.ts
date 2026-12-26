import { Sequelize } from '@sequelize/core';
import { OracleDialect } from '@sequelize/oracle';
import { expect } from 'chai';

describe('OracleDialect#parseConnectionUrl', () => {
  it('recommends an existing option instead of url', () => {
    expect(OracleDialect.getSupportedConnectionOptions()).to.include('connectString');
    expect(
      () => new Sequelize({ dialect: OracleDialect, url: 'oracle://localhost/FREEPDB1' }),
    ).to.throw(
      'The "url" option is not supported by the Oracle dialect. Instead, please use the "connectString" option.',
    );
  });
});
