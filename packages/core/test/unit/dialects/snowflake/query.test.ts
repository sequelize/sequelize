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

  it('parses result columns using their Snowflake data type', async () => {
    const sequelize = createSequelizeInstance({ timezone: 'America/New_York' });
    const date = new Date('2022-07-15T10:20:30.123Z');
    const connection: object = {
      execute({ complete }: { complete(error: null, statement: object, rows: object[]): void }) {
        const statement = {
          getColumns: () =>
            ['timestamp_ntz', 'timestamp_ltz'].map(type => ({
              getName: () => type,
              getType: () => type,
            })),
        };

        complete(null, statement, [
          { timestamp_ntz: date, timestamp_ltz: date },
          { timestamp_ntz: null, timestamp_ltz: null },
        ]);
      },
    };

    const query = new SnowflakeQuery(connection, sequelize, {
      plain: false,
      raw: true,
      type: QueryTypes.SELECT,
    });

    expect(await query.run('SELECT 1')).to.deep.equal([
      { timestamp_ntz: new Date('2022-07-15T14:20:30.123Z'), timestamp_ltz: date },
      { timestamp_ntz: null, timestamp_ltz: null },
    ]);
  });

  it('uses the data type of the last column if several columns have the same name', async () => {
    const sequelize = createSequelizeInstance({ timezone: 'America/New_York' });

    async function select(...columnTypes: string[]) {
      const connection: object = {
        execute({ complete }: { complete(error: null, statement: object, rows: object[]): void }) {
          const statement = {
            getColumns: () =>
              columnTypes.map(type => ({ getName: () => 'at', getType: () => type })),
          };

          complete(null, statement, [{ at: new Date('2022-07-15T10:20:30.123Z') }]);
        },
      };

      const query = new SnowflakeQuery(connection, sequelize, {
        plain: false,
        raw: true,
        type: QueryTypes.SELECT,
      });

      return query.run('SELECT 1');
    }

    const converted = [{ at: new Date('2022-07-15T14:20:30.123Z') }];
    const unchanged = [{ at: new Date('2022-07-15T10:20:30.123Z') }];

    expect(await select('timestamp_ntz', 'timestamp_ntz')).to.deep.equal(converted);
    expect(await select('timestamp_ltz', 'timestamp_ntz')).to.deep.equal(converted);
    expect(await select('timestamp_ntz', 'timestamp_ltz')).to.deep.equal(unchanged);
  });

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
