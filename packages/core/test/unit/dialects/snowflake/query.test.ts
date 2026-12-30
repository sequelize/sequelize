import { DataTypes, QueryTypes } from '@sequelize/core';
import { SnowflakeQuery } from '@sequelize/snowflake';
import { expect } from 'chai';
import {
  allowDeprecationsInSuite,
  createSequelizeInstance,
  getTestDialect,
} from '../../../support.js';

describe('SnowflakeQuery', () => {
  if (getTestDialect() !== 'snowflake') {
    return;
  }

  describe('with quoteIdentifiers: false', () => {
    allowDeprecationsInSuite(['SEQUELIZE0023']);

    it('maps lowercase columns to their attribute, and keeps columns that already match', async () => {
      const sequelize = createSequelizeInstance({ quoteIdentifiers: false });
      const User = sequelize.define(
        'User',
        { firstName: DataTypes.STRING, length: DataTypes.INTEGER },
        { timestamps: false },
      );

      const connection: object = {
        execute({ complete }: { complete(error: null, statement: object, rows: object[]): void }) {
          complete(null, {}, [{ id: 1, firstname: 'Bob', length: 3 }]);
        },
      };

      const query = new SnowflakeQuery(connection, sequelize, {
        model: User,
        plain: true,
        raw: false,
        type: QueryTypes.SELECT,
      });

      const user: any = await query.run('SELECT 1');

      expect(user.get()).to.deep.equal({ id: 1, firstName: 'Bob', length: 3 });
    });
  });
});
