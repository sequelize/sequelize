import { DataTypes, Op, literal } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, expectsql, sequelize } from '../../support.js';

describe('QueryInterface#bulkUpdate', () => {
  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'User',
      {
        firstName: DataTypes.STRING,
      },
      { timestamps: false },
    );

    const Item = sequelize.define(
      'Item',
      {
        name: { type: DataTypes.STRING, columnName: 'label' },
        code: { type: DataTypes.STRING, columnName: 'name' },
      },
      { timestamps: false },
    );

    return { User, Item };
  });

  afterEach(() => {
    sinon.restore();
  });

  // you'll find more replacement tests in query-generator tests
  it('does not parse replacements outside of raw sql', async () => {
    const { User } = vars;
    const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);

    await sequelize.queryInterface.bulkUpdate(
      User.table,
      {
        // values
        firstName: ':injection',
      },
      {
        // where
        firstName: ':injection',
      },
      {
        replacements: {
          injection: 'raw sql',
        },
      },
      {},
    );

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: `UPDATE [Users] SET [firstName]=$sequelize_1 WHERE [firstName] = $sequelize_2`,
      db2: `SELECT * FROM FINAL TABLE (UPDATE "Users" SET "firstName"=$sequelize_1 WHERE "firstName" = $sequelize_2);`,
      oracle: `UPDATE "Users" SET "firstName"=$sequelize_1 WHERE "firstName" = $sequelize_2`,
    });

    expect(firstCall.args[1]?.bind).to.deep.eq({
      sequelize_1: ':injection',
      sequelize_2: ':injection',
    });
  });

  if (['postgres', 'ibmi'].includes(sequelize.dialect.name)) {
    it('uses the primary key of the registered model if the limit option is used', async () => {
      const { User } = vars;
      const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);

      await sequelize.queryInterface.bulkUpdate(
        User.table,
        { firstName: 'John' },
        { firstName: 'Zoe' },
        // @ts-expect-error -- "limit" is not part of the typings of bulkUpdate
        { limit: 1 },
      );

      expectsql(stub.firstCall.args[0], {
        postgres:
          'UPDATE "Users" SET "firstName"=$sequelize_1 WHERE "id" IN (SELECT "id" FROM "Users" WHERE "firstName" = $sequelize_2 ORDER BY "id" LIMIT 1) AND ("firstName" = $sequelize_2)',
        ibmi: 'UPDATE "Users" SET "firstName"=$sequelize_1 WHERE "id" IN (SELECT "id" FROM "Users" WHERE "firstName" = $sequelize_2 ORDER BY "id" FETCH NEXT 1 ROWS ONLY) AND ("firstName" = $sequelize_2)',
      });
    });

    it('does not use the registered model to parse the where option if the limit option is used', async () => {
      const { Item } = vars;
      const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);

      await sequelize.queryInterface.bulkUpdate(
        Item.table,
        { name: 'new' },
        // this is the "name" column, not the "name" attribute
        { name: 'old' },
        // @ts-expect-error -- "limit" is not part of the typings of bulkUpdate
        { limit: 1 },
      );

      expectsql(stub.firstCall.args[0], {
        postgres:
          'UPDATE "Items" SET "name"=$sequelize_1 WHERE "id" IN (SELECT "id" FROM "Items" WHERE "name" = $sequelize_2 ORDER BY "id" LIMIT 1) AND ("name" = $sequelize_2)',
        ibmi: 'UPDATE "Items" SET "name"=$sequelize_1 WHERE "id" IN (SELECT "id" FROM "Items" WHERE "name" = $sequelize_2 ORDER BY "id" FETCH NEXT 1 ROWS ONLY) AND ("name" = $sequelize_2)',
      });
    });
  }

  it('throws if a bind parameter name starts with the reserved "sequelize_" prefix', async () => {
    const { User } = vars;
    sinon.stub(sequelize, 'queryRaw');

    await expect(
      sequelize.queryInterface.bulkUpdate(
        User.table,
        {
          firstName: literal('$sequelize_test'),
        },
        {},
        {
          bind: {
            sequelize_test: 'raw sql',
          },
        },
      ),
    ).to.be.rejectedWith(
      'Bind parameters cannot start with "sequelize_", these bind parameters are reserved by Sequelize.',
    );
  });

  it('merges user-provided bind parameters with sequelize-generated bind parameters (object bind)', async () => {
    const { User } = vars;
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.bulkUpdate(
      User.table,
      {
        firstName: 'newName',
      },
      {
        // where
        firstName: { [Op.eq]: literal('$one') },
      },
      {
        bind: { one: 'bind1' },
      },
    );

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: 'UPDATE [Users] SET [firstName]=$sequelize_1 WHERE [firstName] = $one',
      db2: `SELECT * FROM FINAL TABLE (UPDATE "Users" SET "firstName"=$sequelize_1 WHERE "firstName" = $one);`,
      oracle: `UPDATE "Users" SET "firstName"=$sequelize_1 WHERE "firstName" = $one`,
    });

    expect(firstCall.args[1]?.bind).to.deep.eq({
      sequelize_1: 'newName',
      one: 'bind1',
    });
  });

  it('merges user-provided bind parameters with sequelize-generated bind parameters (array bind)', async () => {
    const { User } = vars;
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.bulkUpdate(
      User.table,
      {
        firstName: 'newName',
      },
      {
        // where
        firstName: { [Op.eq]: literal('$1') },
      },
      {
        bind: ['bind1'],
      },
    );

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: 'UPDATE [Users] SET [firstName]=$sequelize_1 WHERE [firstName] = $1',
      db2: `SELECT * FROM FINAL TABLE (UPDATE "Users" SET "firstName"=$sequelize_1 WHERE "firstName" = $1);`,
      oracle: `UPDATE "Users" SET "firstName"=$sequelize_1 WHERE "firstName" = $1`,
    });

    expect(firstCall.args[1]?.bind).to.deep.eq({
      sequelize_1: 'newName',
      1: 'bind1',
    });
  });
});
