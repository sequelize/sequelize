import { DataTypes } from '@sequelize/core';
import type { SinonStub } from 'sinon';
import sinon from 'sinon';
import { beforeAll2, expectsql, sequelize } from '../../support';

describe('Model.restore', () => {
  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'User',
      { name: DataTypes.STRING },
      { paranoid: true, updatedAt: false },
    );

    const UserWithDefault = sequelize.define(
      'UserWithDefault',
      { name: DataTypes.STRING, deletedAt: { type: DataTypes.DATE, defaultValue: new Date(0) } },
      { paranoid: true, updatedAt: false },
    );

    return { User, UserWithDefault };
  });

  let stub: SinonStub;
  before(() => {
    stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
  });

  beforeEach(() => {
    stub.resetHistory();
  });

  after(() => {
    stub.restore();
  });

  it('only restores deleted rows', async () => {
    const { User } = vars;

    await User.restore({ where: { name: 'foo' } });

    expectsql(stub.firstCall.args[0], {
      default:
        'UPDATE [Users] SET [deletedAt]=$sequelize_1 WHERE [deletedAt] IS NOT NULL AND [name] = $sequelize_2',
      db2: 'SELECT * FROM FINAL TABLE (UPDATE "Users" SET "deletedAt"=$sequelize_1 WHERE "deletedAt" IS NOT NULL AND "name" = $sequelize_2);',
    });
  });

  it('only restores deleted rows if deletedAt has a default value', async () => {
    const { UserWithDefault } = vars;

    await UserWithDefault.restore({ where: { name: 'foo' } });

    expectsql(stub.firstCall.args[0], {
      default:
        'UPDATE [UserWithDefaults] SET [deletedAt]=$sequelize_1 WHERE ([deletedAt] != $sequelize_2 OR [deletedAt] IS NULL) AND [name] = $sequelize_3',
      db2: 'SELECT * FROM FINAL TABLE (UPDATE "UserWithDefaults" SET "deletedAt"=$sequelize_1 WHERE ("deletedAt" != $sequelize_2 OR "deletedAt" IS NULL) AND "name" = $sequelize_3);',
    });
  });
});
