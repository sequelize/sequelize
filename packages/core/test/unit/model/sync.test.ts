import type { SyncOptions } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { createSequelizeInstance, sequelize } from '../../support';

const dialect = sequelize.dialect;

describe('Model#sync', () => {
  if (!dialect.supports.schemas) {
    return;
  }

  it('drops the table in the schema passed to sync', async () => {
    const User = sequelize.define('SyncDropUser', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
    });

    const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
    try {
      await User.sync({ force: true, schema: 'tenant' });
    } finally {
      stub.restore();
    }

    const dropQuery = stub
      .getCalls()
      .map(call => String(call.args[0]))
      .find(query => query.includes('DROP TABLE'));

    expect(dropQuery).to.include(
      sequelize.queryGenerator.quoteTable({ tableName: User.table.tableName, schema: 'tenant' }),
    );
  });

  it('rejects a sync schema when the model already declares another one', async () => {
    const User = sequelize.define('SyncSchemaUser', {}, { schema: 'other' });

    const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
    try {
      await expect(User.sync({ schema: 'tenant' })).to.be.rejectedWith(
        /already specifies schema other/,
      );
    } finally {
      stub.restore();
    }

    expect(stub.callCount).to.eq(0);
  });
});

describe('Sequelize#sync', () => {
  if (!dialect.supports.schemas) {
    return;
  }

  async function getForeignKeyQueries(schemaOfHook?: string, options?: SyncOptions) {
    const cyclicSequelize = createSequelizeInstance();
    const User = cyclicSequelize.define('User');
    const Team = cyclicSequelize.define('Team');
    User.belongsTo(Team, { foreignKey: 'teamId' });
    Team.belongsTo(User, { foreignKey: 'ownerId' });

    if (schemaOfHook) {
      for (const model of [User, Team]) {
        model.hooks.addListener('beforeSync', syncOptions => {
          syncOptions.schema = schemaOfHook;
        });
      }
    }

    const stub = sinon.stub(cyclicSequelize, 'queryRaw').resolves([[], 0]);
    await cyclicSequelize.sync(options);

    return stub
      .getCalls()
      .map(call => String(call.args[0]))
      .filter(query => query.includes('REFERENCES'));
  }

  function expectForeignKeysInSchema(queries: string[], schema: string) {
    const users = sequelize.queryGenerator.quoteTable({ tableName: 'Users', schema });
    const teams = sequelize.queryGenerator.quoteTable({ tableName: 'Teams', schema });

    expect(queries).to.have.length(2);
    expect(queries[0]).to.include(`ALTER TABLE ${users} `).and.to.include(`REFERENCES ${teams} `);
    expect(queries[1]).to.include(`ALTER TABLE ${teams} `).and.to.include(`REFERENCES ${users} `);
  }

  it('adds the foreign keys of cyclic models in the schema passed to sync', async () => {
    expectForeignKeysInSchema(
      await getForeignKeyQueries(undefined, { schema: 'tenant' }),
      'tenant',
    );
  });

  it('adds the foreign keys of cyclic models in the schema set by a beforeSync hook', async () => {
    expectForeignKeysInSchema(await getForeignKeyQueries('tenant'), 'tenant');
  });
});
