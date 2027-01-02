import type { FindAttributeOptions, FindOptions } from '@sequelize/core';
import { DataTypes, col, fn, literal } from '@sequelize/core';
import { expect } from 'chai';
import type { SinonStub } from 'sinon';
import sinon from 'sinon';
import { beforeAll2, expectsql, sequelize } from '../../support.js';

const { queryGenerator } = sequelize;

function quote(...identifiers: string[]): string {
  return identifiers.map(identifier => queryGenerator.quoteIdentifier(identifier)).join('.');
}

describe('keys of separate includes', () => {
  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'User',
      {
        code: {
          type: DataTypes.STRING,
          allowNull: false,
          unique: true,
          columnName: 'user_code',
        },
        otherCode: DataTypes.STRING,
        sourceKey2: DataTypes.STRING,
      },
      { timestamps: false },
    );
    const Task = sequelize.define('Task', {}, { timestamps: false });
    const tasks = User.hasMany(Task, { as: 'tasks', sourceKey: 'code', foreignKey: 'userCode' });
    const task = User.hasOne(Task, {
      as: 'sourceKey',
      foreignKey: 'userId',
      inverse: { as: 'sourceKeyUser' },
    });

    return { User, tasks, task };
  });

  let queryRaw: SinonStub;

  beforeEach(() => {
    queryRaw = sinon.stub(sequelize, 'queryRaw').resolves([] as any);
  });

  afterEach(() => {
    queryRaw.restore();
  });

  async function getSql(attributes: FindAttributeOptions, options?: FindOptions): Promise<string> {
    await vars.User.findAll({
      attributes,
      include: [{ association: vars.tasks, separate: true }],
      ...options,
    });

    return queryRaw.lastCall.args[0];
  }

  it('are selected under an alias if another value has their name', async () => {
    expectsql(await getSql(['id', ['otherCode', 'code']]), {
      default: `
        SELECT [User].[id], [User].[otherCode] AS [code], [User].[user_code] AS [sourceKey]
        FROM [Users] AS [User];
      `,
      oracle: `
        SELECT "User"."id", "User"."otherCode" AS "code", "User"."user_code" AS "sourceKey"
        FROM "Users" "User";
      `,
    });
  });

  it('are selected under an alias that is not used yet', async () => {
    const key = `${quote('User', 'user_code')} AS ${quote('sourceKey3')}`;

    expect(
      await getSql([
        ['otherCode', 'code'],
        ['otherCode', 'SOURCEKEY'],
      ]),
    ).to.include(key);
    expect(
      await getSql([['otherCode', 'code']], {
        include: [{ association: vars.tasks, separate: true }, { association: vars.task }],
      }),
    ).to.include(key);
  });

  it('are selected under an alias if a literal has their name', async () => {
    const attribute = literal(`${quote('otherCode')} AS ${quote('code')}`);
    const key = `${quote('User', 'user_code')} AS ${quote('sourceKey')}`;

    expect(await getSql(['code', attribute])).to.include(key);
    // the last column is used, which is the key
    expect(await getSql([attribute, 'code'])).not.to.include(key);
    // the result of a subquery cannot have two columns with the same name
    expect(await getSql([attribute, 'code'], { limit: 1, subQuery: true })).to.include(key);

    const otherName = literal(`${quote('otherCode')} AS ${quote('other code')}`);
    expect(await getSql(['code', otherName])).not.to.include(key);
  });

  it('are not selected a second time if the query already selects them', async () => {
    const attributesList: FindAttributeOptions[] = [
      ['code'],
      ['id'],
      [['user_code', 'code']],
      [[col('user_code'), 'code']],
      [[col('User.user_code'), 'code']],
      [[fn('MAX', col('user_code')), 'code']],
    ];

    for (const attributes of attributesList) {
      // eslint-disable-next-line no-await-in-loop -- getSql returns the SQL of the last query
      const sql = await getSql(attributes);
      expect(sql.split(quote('user_code'))).to.have.length(2);
    }
  });
});
