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

  it('adds the foreign keys of cyclic models to the table that Model.sync created', async () => {
    const cyclicSequelize = createSequelizeInstance();
    const User = cyclicSequelize.define('User');
    const Team = cyclicSequelize.define('Team');
    const Log = cyclicSequelize.define('Log');
    User.belongsTo(Team, { foreignKey: 'teamId' });
    Team.belongsTo(User, { foreignKey: 'ownerId' });
    Log.belongsTo(User, { foreignKey: 'userId' });
    Log.hooks.addListener('beforeSync', options => {
      options.schema = 'tenant';
    });

    const stub = sinon.stub(cyclicSequelize, 'queryRaw').resolves([[], 0]);
    await cyclicSequelize.sync();

    const { queryGenerator } = cyclicSequelize;
    const foreignKeyQueries = stub
      .getCalls()
      .map(call => String(call.args[0]))
      .filter(query => query.includes('REFERENCES'));

    expect(foreignKeyQueries).to.have.length(3);
    for (const table of [
      User.table,
      Team.table,
      { tableName: Log.table.tableName, schema: 'tenant' },
    ]) {
      const quotedTable = `ALTER TABLE ${queryGenerator.quoteTable(table)} `;
      expect(foreignKeyQueries.filter(query => query.includes(quotedTable))).to.have.length(1);
    }
  });
});
