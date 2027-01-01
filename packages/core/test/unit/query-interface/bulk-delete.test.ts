import { DataTypes, Op, sql } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, expectsql, sequelize } from '../../support.js';

describe('QueryInterface#bulkDelete', () => {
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
  it('does not parse replacements outside of raw sql', async () => {
    const { User } = vars;
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.bulkDelete(User, {
      where: { firstName: ':id' },
      replacements: {
        limit: 1,
        id: '123',
      },
    });

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: `DELETE FROM [Users] WHERE [firstName] = ':id'`,
      mssql: `DELETE FROM [Users] WHERE [firstName] = N':id'; SELECT @@ROWCOUNT AS AFFECTEDROWS;`,
    });

    expect(firstCall.args[1]?.bind).to.be.undefined;
  });

  it('deletes all rows if no option is specified', async () => {
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.bulkDelete('Users');
    await sequelize.queryInterface.bulkDelete('Users', {});
    await sequelize.queryInterface.bulkDelete('Users', { benchmark: true, logging: false });

    expect(stub.callCount).to.eq(3);
    for (const call of stub.getCalls()) {
      expectsql(call.args[0], {
        default: `DELETE FROM [Users]`,
        mssql: `DELETE FROM [Users]; SELECT @@ROWCOUNT AS AFFECTEDROWS;`,
      });
    }
  });

  it('accepts custom options if the where option is specified', async () => {
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.bulkDelete('Users', {
      where: { firstName: 'Zoe' },
      // @ts-expect-error -- custom option
      customOption: true,
    });

    expect(stub.callCount).to.eq(1);
    expectsql(stub.getCall(0).args[0], {
      default: `DELETE FROM [Users] WHERE [firstName] = 'Zoe'`,
      mssql: `DELETE FROM [Users] WHERE [firstName] = N'Zoe'; SELECT @@ROWCOUNT AS AFFECTEDROWS;`,
    });
  });

  describe('when called with the Sequelize 6 signature', () => {
    const signatureError =
      'QueryInterface#bulkDelete expects a table and an options object. The condition must be specified using the "where" option: bulkDelete(table, { where, ...options }).';

    function unknownOptionsError(options: string) {
      return `QueryInterface#bulkDelete received unknown options without a "where" option: ${options}. The condition must be specified using the "where" option: bulkDelete(table, { where, ...options }).`;
    }

    const cases: Array<{ name: string; args: unknown[]; error: string }> = [
      {
        name: 'a condition and options',
        args: [{ firstName: 'Zoe' }, {}],
        error: signatureError,
      },
      {
        name: 'a condition and undefined options',
        args: [{ limit: 1 }, undefined],
        error: signatureError,
      },
      { name: 'a null condition and options', args: [null, {}], error: signatureError },
      { name: 'a null condition', args: [null], error: signatureError },
      {
        name: 'a condition',
        args: [{ firstName: 'Zoe', id: 1 }],
        error: unknownOptionsError('firstName, id'),
      },
      {
        name: 'a condition whose value is undefined',
        args: [{ firstName: undefined }],
        error: unknownOptionsError('firstName'),
      },
      {
        name: 'a condition that uses an operator',
        args: [{ [Op.or]: [{ id: 1 }, { id: 2 }] }],
        error: unknownOptionsError('Symbol(or)'),
      },
      {
        name: 'a literal condition',
        args: [sql.literal('id = 1')],
        error: unknownOptionsError('val'),
      },
    ];

    for (const { name, args, error } of cases) {
      it(`rejects ${name}`, async () => {
        const stub = sinon.stub(sequelize, 'queryRaw');

        await expect(
          // @ts-expect-error -- testing invalid arguments
          sequelize.queryInterface.bulkDelete('Users', ...args),
        ).to.be.rejectedWith(TypeError, error);

        expect(stub.callCount).to.eq(0);
      });
    }
  });
});
