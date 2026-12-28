import { DataTypes, Sequelize } from '@sequelize/core';
import { OracleDialect } from '@sequelize/oracle';
import { expect } from 'chai';
import sinon from 'sinon';

describe('OracleQueryInterface#upsert', () => {
  const sequelize = new Sequelize({ dialect: OracleDialect });

  const User = sequelize.define(
    'User',
    {
      tenant: { type: DataTypes.INTEGER, unique: 'tenant_slug' },
      slug: { type: DataTypes.STRING, unique: 'tenant_slug' },
      email: { type: DataTypes.STRING, unique: true },
      city: DataTypes.STRING,
    },
    { timestamps: false },
  );

  afterEach(() => {
    sinon.restore();
  });

  async function getUpsertSql(values: Record<string, unknown>) {
    const stub = sinon.stub(sequelize, 'queryRaw').resolves([{}, true] as any);
    await User.upsert(values, { returning: false });

    return stub.firstCall.args[0];
  }

  it('matches on a complete unique key if the primary key is null', async () => {
    const sql = await getUpsertSql({ id: null, email: 'a', city: 'b' });

    expect(sql).to.contain(
      'UPDATE "Users" SET "email"=$sequelize_1,"city"=$sequelize_2 WHERE "email" = $sequelize_3;',
    );
  });

  it('matches on a complete unique key if another unique key is incomplete', async () => {
    const sql = await getUpsertSql({ tenant: 1, email: 'a', city: 'b' });

    expect(sql).to.contain(
      'UPDATE "Users" SET "tenant"=$sequelize_1,"email"=$sequelize_2,"city"=$sequelize_3 WHERE "email" = $sequelize_4;',
    );
  });

  it('inserts if no key is complete', async () => {
    const sql = await getUpsertSql({ id: null, tenant: 1, city: 'b' });

    expect(sql).to.match(/^BEGIN INSERT INTO "Users"/);
    expect(sql).not.to.contain('UPDATE');
  });
});
