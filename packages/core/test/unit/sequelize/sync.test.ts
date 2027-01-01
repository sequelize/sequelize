import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { createSequelizeInstance, sequelize } from '../../support.js';

const dialect = sequelize.dialect;

describe('Sequelize#sync', () => {
  if (!dialect.supports.schemas) {
    return;
  }

  let localSequelize: ReturnType<typeof createSequelizeInstance> | undefined;

  afterEach(async () => {
    if (localSequelize) {
      await localSequelize.close();
    }

    sinon.restore();
  });

  it('drops tables in the schema passed to sync when force is true #18423', async () => {
    localSequelize = createSequelizeInstance();

    const User = localSequelize.define('BulkSyncDropUser', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
    });
    const Task = localSequelize.define('BulkSyncDropTask', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
      userId: { type: DataTypes.INTEGER },
    });
    Task.belongsTo(User);

    const stub = sinon.stub(localSequelize, 'queryRaw').resolves([[], 0]);
    sinon.stub(localSequelize.queryInterface, 'syncGeneratedColumnTriggers').resolves();

    await localSequelize.sync({ force: true, schema: 'tenant' });

    const dropQueries = stub
      .getCalls()
      .map(call => String(call.args[0]))
      .filter(query => query.includes('DROP TABLE'));

    expect(dropQueries.length).to.be.greaterThan(0);

    const quotedUser = localSequelize.queryGenerator.quoteTable({
      tableName: User.table.tableName,
      schema: 'tenant',
    });
    const quotedTask = localSequelize.queryGenerator.quoteTable({
      tableName: Task.table.tableName,
      schema: 'tenant',
    });

    for (const dropQuery of dropQueries) {
      expect(dropQuery.includes(quotedUser) || dropQuery.includes(quotedTask), dropQuery).to.be
        .true;
    }

    expect(dropQueries.some(query => query.includes(quotedUser))).to.be.true;
    expect(dropQueries.some(query => query.includes(quotedTask))).to.be.true;
  });
});

describe('Sequelize#drop', () => {
  if (!dialect.supports.schemas) {
    return;
  }

  let localSequelize: ReturnType<typeof createSequelizeInstance> | undefined;

  afterEach(async () => {
    if (localSequelize) {
      await localSequelize.close();
    }

    sinon.restore();
  });

  it('drops tables in the schema option rather than the default schema #18423', async () => {
    localSequelize = createSequelizeInstance();

    const User = localSequelize.define('BulkDropSchemaUser', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
    });

    const stub = sinon.stub(localSequelize, 'queryRaw').resolves([[], 0]);

    await localSequelize.drop({ schema: 'tenant' });

    const dropQueries = stub
      .getCalls()
      .map(call => String(call.args[0]))
      .filter(query => query.includes('DROP TABLE'));

    expect(dropQueries.length).to.be.greaterThan(0);

    const quotedUser = localSequelize.queryGenerator.quoteTable({
      tableName: User.table.tableName,
      schema: 'tenant',
    });
    const defaultUser = localSequelize.queryGenerator.quoteTable(User.table);

    for (const dropQuery of dropQueries) {
      expect(dropQuery).to.include(quotedUser);
      expect(dropQuery).to.not.include(`DROP TABLE IF EXISTS ${defaultUser}`);
    }
  });

  it('does not drop anything if one of the models already declares another schema', async () => {
    localSequelize = createSequelizeInstance();

    const Country = localSequelize.define('BulkDropCountry', {}, { schema: 'other' });
    const User = localSequelize.define('BulkDropUser', {});
    User.belongsTo(Country);

    const stub = sinon.stub(localSequelize, 'queryRaw').resolves([[], 0]);

    await expect(localSequelize.drop({ schema: 'tenant' })).to.be.rejectedWith(
      'Model BulkDropCountry already specifies schema other',
    );
    expect(stub.callCount).to.eq(0);
  });

  it('inspects foreign keys in the schema option before dropping cyclically dependent models #18423', async () => {
    localSequelize = createSequelizeInstance();

    const A = localSequelize.define('CyclicDropA', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
      bId: { type: DataTypes.INTEGER },
    });
    const B = localSequelize.define('CyclicDropB', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
      aId: { type: DataTypes.INTEGER },
    });
    A.belongsTo(B, { foreignKey: 'bId' });
    B.belongsTo(A, { foreignKey: 'aId' });

    expect(localSequelize.models.getModelsTopoSortedByForeignKey()).to.eq(null);

    const showConstraints = sinon
      .stub(localSequelize.queryInterface, 'showConstraints')
      .resolves([]);
    const stub = sinon.stub(localSequelize, 'queryRaw').resolves([[], 0]);

    await localSequelize.drop({ schema: 'tenant' });

    expect(showConstraints.getCalls().map(call => call.args[0])).to.deep.equal([
      { ...A.table, schema: 'tenant' },
      { ...B.table, schema: 'tenant' },
    ]);

    const dropQueries = stub
      .getCalls()
      .map(call => String(call.args[0]))
      .filter(query => query.includes('DROP TABLE'));

    expect(dropQueries.length).to.be.greaterThan(0);
    for (const dropQuery of dropQueries) {
      expect(dropQuery).to.include('tenant');
    }
  });
});
