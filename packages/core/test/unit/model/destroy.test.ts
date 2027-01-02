import { DataTypes, sql } from '@sequelize/core';
import { expect } from 'chai';
import type { SinonStub } from 'sinon';
import sinon from 'sinon';
import { beforeAll2, expectsql, sequelize } from '../../support.js';

describe('Model.destroy', () => {
  const User = sequelize.define('User', {
    name: DataTypes.STRING,
    secretValue: DataTypes.INTEGER,
  });

  const vars = beforeAll2(() => {
    const ParanoidUser = sequelize.define(
      'ParanoidUser',
      { name: DataTypes.STRING },
      { paranoid: true, updatedAt: false },
    );

    return { ParanoidUser };
  });

  let stubDelete: SinonStub;
  before(() => {
    stubDelete = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
  });

  beforeEach(() => {
    stubDelete.resetHistory();
  });

  after(() => {
    stubDelete.restore();
  });

  it('can detect complex objects', async () => {
    class Where {
      secretValue = '1';
    }

    await expect(
      User.destroy({
        // @ts-expect-error -- testing that class instances are rejected
        where: new Where(),
      }),
    ).to.be.rejectedWith('Invalid value received for the "where" option.');
  });

  it('combines sql expressions with the paranoid clause', async () => {
    const { ParanoidUser } = vars;

    await ParanoidUser.destroy({ where: sql`1 = 1` });

    expectsql(stubDelete.firstCall.args[0], {
      default:
        'UPDATE [ParanoidUsers] SET [deletedAt]=$sequelize_1 WHERE [deletedAt] IS NULL AND 1 = 1',
      db2: 'SELECT * FROM FINAL TABLE (UPDATE "ParanoidUsers" SET "deletedAt"=$sequelize_1 WHERE "deletedAt" IS NULL AND 1 = 1);',
    });
  });

  it('combines arrays with the paranoid clause', async () => {
    const { ParanoidUser } = vars;

    await ParanoidUser.destroy({ where: [{ name: 'foo' }, sql`1 = 1`] });

    expectsql(stubDelete.firstCall.args[0], {
      default:
        'UPDATE [ParanoidUsers] SET [deletedAt]=$sequelize_1 WHERE [deletedAt] IS NULL AND ([name] = $sequelize_2 AND 1 = 1)',
      db2: 'SELECT * FROM FINAL TABLE (UPDATE "ParanoidUsers" SET "deletedAt"=$sequelize_1 WHERE "deletedAt" IS NULL AND ("name" = $sequelize_2 AND 1 = 1));',
    });
  });

  if (sequelize.dialect.name === 'oracle') {
    it('combines the limit option with the paranoid clause', async () => {
      const { ParanoidUser } = vars;

      await ParanoidUser.destroy({ where: { name: 'foo' }, limit: 1 });

      expectsql(stubDelete.firstCall.args[0], {
        oracle:
          'UPDATE "ParanoidUsers" SET "deletedAt"=$sequelize_1 WHERE ("deletedAt" IS NULL AND "name" = $sequelize_2) AND rownum <= 1',
      });
    });
  }
});
