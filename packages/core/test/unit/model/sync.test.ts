import type { DataType, Sequelize, SyncOptions, TableNameWithSchema } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { createSequelizeInstance, sequelize } from '../../support.js';

const dialect = sequelize.dialect;

// A model cannot explicitly declare the default schema if the default schema is the same as not specifying one.
function skipIfDefaultSchemaIsImplicit(context: Mocha.Context) {
  if (dialect.getDefaultSchema() === '') {
    context.skip();
  }
}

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

  it('does not move a model that explicitly declares the default schema', async function () {
    skipIfDefaultSchemaIsImplicit(this);

    const defaultSchema = dialect.getDefaultSchema();
    const User = sequelize.define('SyncExplicitDefaultSchemaUser', {}, { schema: defaultSchema });

    const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
    try {
      await User.sync({ schema: 'tenant' });
    } finally {
      stub.restore();
    }

    const createQuery = stub
      .getCalls()
      .map(call => String(call.args[0]))
      .find(query => query.includes('CREATE TABLE'));

    expect(createQuery).to.include(
      sequelize.queryGenerator.quoteTable({
        tableName: User.table.tableName,
        schema: defaultSchema,
      }),
    );
    expect(createQuery).to.not.include(
      sequelize.queryGenerator.quoteTable({ tableName: User.table.tableName, schema: 'tenant' }),
    );
  });

  it('moves a scoped variant of a model that does not declare a schema', async () => {
    const User = sequelize.define(
      'SyncScopedImplicitSchemaUser',
      { id: { type: DataTypes.INTEGER, primaryKey: true } },
      { scopes: { active: { where: { id: 1 } } } },
    );

    const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
    try {
      await User.withScope('active').sync({ schema: 'tenant' });
    } finally {
      stub.restore();
    }

    const createQuery = stub
      .getCalls()
      .map(call => String(call.args[0]))
      .find(query => query.includes('CREATE TABLE'));

    expect(createQuery).to.include(
      sequelize.queryGenerator.quoteTable({ tableName: User.table.tableName, schema: 'tenant' }),
    );
  });

  it('does not move a scoped variant of a model that explicitly declares the default schema', async function () {
    skipIfDefaultSchemaIsImplicit(this);

    const defaultSchema = dialect.getDefaultSchema();
    const User = sequelize.define(
      'SyncScopedExplicitDefaultSchemaUser',
      { id: { type: DataTypes.INTEGER, primaryKey: true } },
      { schema: defaultSchema, scopes: { active: { where: { id: 1 } } } },
    );

    const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
    try {
      await User.withScope('active').sync({ schema: 'tenant' });
    } finally {
      stub.restore();
    }

    const createQuery = stub
      .getCalls()
      .map(call => String(call.args[0]))
      .find(query => query.includes('CREATE TABLE'));

    expect(createQuery).to.include(
      sequelize.queryGenerator.quoteTable({
        tableName: User.table.tableName,
        schema: defaultSchema,
      }),
    );
    expect(createQuery).to.not.include(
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

  async function syncAndGetForeignKeyQueries(instance: Sequelize, options?: SyncOptions) {
    const stub = sinon.stub(instance, 'queryRaw').resolves([[], 0]);
    // @ts-expect-error -- not typed
    sinon.stub(instance.queryInterface, 'ensureEnums').resolves();
    await instance.sync(options);

    return stub
      .getCalls()
      .map(call => String(call.args[0]))
      .filter(query => query.includes('REFERENCES'));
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

    return syncAndGetForeignKeyQueries(cyclicSequelize, options);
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

  it('keeps references of cyclic models to a table in another schema', async () => {
    const cyclicSequelize = createSequelizeInstance();
    const User = cyclicSequelize.define('User', {}, { schema: 'app' });
    const Team = cyclicSequelize.define('Team');
    User.belongsTo(Team, { foreignKey: 'teamId' });
    Team.belongsTo(User, { foreignKey: 'ownerId' });

    const queries = await syncAndGetForeignKeyQueries(cyclicSequelize);

    expect(queries).to.have.length(2);
    expect(queries.find(query => query.includes('teamId'))).to.include(
      `REFERENCES ${sequelize.queryGenerator.quoteTable(Team)} `,
    );
    expect(queries.find(query => query.includes('ownerId'))).to.include(
      `REFERENCES ${sequelize.queryGenerator.quoteTable(User)} `,
    );
  });

  it('keeps references to a model that explicitly declares the default schema', async function () {
    skipIfDefaultSchemaIsImplicit(this);

    const defaultSchema = dialect.getDefaultSchema();
    const instance = createSequelizeInstance();
    const Role = instance.define('Role', {}, { schema: defaultSchema });
    const User = instance.define('User');
    User.belongsTo(Role, { foreignKey: 'roleId' });

    const stub = sinon.stub(instance, 'queryRaw').resolves([[], 0]);
    // @ts-expect-error -- not typed
    sinon.stub(instance.queryInterface, 'ensureEnums').resolves();
    await instance.sync({ schema: 'tenant' });

    const createUsersQuery = stub
      .getCalls()
      .map(call => String(call.args[0]))
      .find(
        query =>
          query.includes('CREATE TABLE') &&
          query.includes(
            instance.queryGenerator.quoteTable({ tableName: 'Users', schema: 'tenant' }),
          ),
      );

    expect(createUsersQuery).to.include(
      `REFERENCES ${instance.queryGenerator.quoteTable({ tableName: 'Roles', schema: defaultSchema })} `,
    );
    expect(createUsersQuery).to.not.include(
      instance.queryGenerator.quoteTable({ tableName: 'Roles', schema: 'tenant' }),
    );
  });

  async function syncAndGetCreateTableQuery(instance: Sequelize, table: TableNameWithSchema) {
    const stub = sinon.stub(instance, 'queryRaw').resolves([[], 0]);
    // @ts-expect-error -- not typed
    sinon.stub(instance.queryInterface, 'ensureEnums').resolves();
    await instance.sync({ schema: 'tenant' });

    return stub
      .getCalls()
      .map(call => String(call.args[0]))
      .find(
        query =>
          query.includes('CREATE TABLE') &&
          query.includes(instance.queryGenerator.quoteTable(table)),
      );
  }

  it('moves references of a model that explicitly declares the default schema to moved models', async function () {
    skipIfDefaultSchemaIsImplicit(this);

    const defaultSchema = dialect.getDefaultSchema();
    const instance = createSequelizeInstance();
    const User = instance.define('User');
    const Team = instance.define('Team', {}, { schema: defaultSchema });
    Team.belongsTo(User, { foreignKey: 'ownerId' });

    const createTeamsQuery = await syncAndGetCreateTableQuery(instance, Team.table);

    expect(createTeamsQuery).to.include(
      `REFERENCES ${instance.queryGenerator.quoteTable({ tableName: 'Users', schema: 'tenant' })} `,
    );
  });

  it('moves references to the target of an association that shares its table with a model that explicitly declares the default schema', async function () {
    skipIfDefaultSchemaIsImplicit(this);

    const defaultSchema = dialect.getDefaultSchema();
    const instance = createSequelizeInstance();
    const Role = instance.define('Role', {}, { tableName: 'Roles' });
    instance.define('SharedRole', {}, { tableName: 'Roles', schema: defaultSchema });
    const User = instance.define('User');
    User.belongsTo(Role, { foreignKey: 'roleId' });

    const createUsersQuery = await syncAndGetCreateTableQuery(instance, {
      tableName: 'Users',
      schema: 'tenant',
    });

    expect(createUsersQuery).to.include(
      `REFERENCES ${instance.queryGenerator.quoteTable({ tableName: 'Roles', schema: 'tenant' })} `,
    );
  });

  it('resolves the references of cyclic models when one explicitly declares the default schema', async function () {
    skipIfDefaultSchemaIsImplicit(this);

    const defaultSchema = dialect.getDefaultSchema();
    const cyclicSequelize = createSequelizeInstance();
    const User = cyclicSequelize.define('User');
    const Team = cyclicSequelize.define('Team', {}, { schema: defaultSchema });
    User.belongsTo(Team, { foreignKey: 'teamId' });
    Team.belongsTo(User, { foreignKey: 'ownerId' });

    const queries = await syncAndGetForeignKeyQueries(cyclicSequelize, { schema: 'tenant' });
    const users = sequelize.queryGenerator.quoteTable({ tableName: 'Users', schema: 'tenant' });
    const teams = sequelize.queryGenerator.quoteTable({
      tableName: 'Teams',
      schema: defaultSchema,
    });

    expect(queries).to.have.length(2);
    expect(queries.find(query => query.includes('teamId')))
      .to.include(`ALTER TABLE ${users} `)
      .and.to.include(`REFERENCES ${teams} `);
    expect(queries.find(query => query.includes('ownerId')))
      .to.include(`ALTER TABLE ${teams} `)
      .and.to.include(`REFERENCES ${users} `);
  });

  it('checks whether the tables of cyclic models exist in the schema that sync will use', async function () {
    skipIfDefaultSchemaIsImplicit(this);

    const defaultSchema = dialect.getDefaultSchema();
    const cyclicSequelize = createSequelizeInstance();
    const User = cyclicSequelize.define('User');
    const Team = cyclicSequelize.define('Team', {}, { schema: defaultSchema });
    User.belongsTo(Team, { foreignKey: 'teamId' });
    Team.belongsTo(User, { foreignKey: 'ownerId' });

    sinon.stub(cyclicSequelize, 'queryRaw').resolves([[], 0]);
    // @ts-expect-error -- not typed
    sinon.stub(cyclicSequelize.queryInterface, 'ensureEnums').resolves();
    const tableExists = sinon.stub(cyclicSequelize.queryInterface, 'tableExists').resolves(false);
    await cyclicSequelize.sync({ schema: 'tenant' });

    const checkedTables = tableExists.getCalls().map(call => call.args[0]);
    expect(checkedTables).to.deep.include({ ...User.table, schema: 'tenant' });
    expect(checkedTables).to.deep.include({ ...Team.table });
    expect(checkedTables).to.not.deep.include({ ...Team.table, schema: 'tenant' });
  });

  it('supports ENUM columns with a foreign key in cyclic models', async () => {
    async function getRoleQueries(type: DataType) {
      const cyclicSequelize = createSequelizeInstance();
      const User = cyclicSequelize.define('User', {
        role: { type, references: { table: 'Roles', key: 'name' } },
      });
      const Team = cyclicSequelize.define('Team');
      User.belongsTo(Team, { foreignKey: 'teamId' });
      Team.belongsTo(User, { foreignKey: 'ownerId' });

      const queries = await syncAndGetForeignKeyQueries(cyclicSequelize);

      return queries.filter(query => query.includes('Roles'));
    }

    const queries = await getRoleQueries(DataTypes.ENUM('admin', 'member'));

    expect(queries).to.have.length(1);
    expect(queries).to.deep.eq(await getRoleQueries(DataTypes.STRING));
  });

  it('limits the referential actions of cyclic models in the order of the attributes', async () => {
    const cyclicSequelize = createSequelizeInstance();
    const User = cyclicSequelize.define('User');
    const Team = cyclicSequelize.define('Team');
    User.belongsTo(Team, {
      as: 'first',
      foreignKey: { name: 'firstId', columnName: '2', onDelete: 'CASCADE' },
    });
    User.belongsTo(Team, {
      as: 'second',
      foreignKey: { name: 'secondId', columnName: '1', onDelete: 'CASCADE' },
    });
    Team.belongsTo(User, { foreignKey: 'ownerId' });

    const queries = await syncAndGetForeignKeyQueries(cyclicSequelize);
    const column = sequelize.queryGenerator.quoteIdentifier('2');

    expect(queries).to.have.length(3);
    expect(queries.find(query => query.includes(`(${column})`))).to.include('ON DELETE CASCADE');
  });
});

describe('Model#drop', () => {
  if (!dialect.supports.schemas) {
    return;
  }

  it('drops the table in the schema passed to drop #18423', async () => {
    const User = sequelize.define('DropSchemaUser', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
    });

    const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
    try {
      await User.drop({ schema: 'tenant' });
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
    expect(dropQuery).to.not.include(
      `DROP TABLE IF EXISTS ${sequelize.queryGenerator.quoteTable(User.table)}`,
    );
  });

  it('drops a model that explicitly declares the default schema from the schema passed to drop', async () => {
    const defaultSchema = dialect.getDefaultSchema();
    const User = sequelize.define('DropExplicitDefaultSchemaUser', {}, { schema: defaultSchema });

    const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
    try {
      await User.drop({ schema: 'tenant' });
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

  it('rejects a drop schema when the model already declares another one #18423', async () => {
    const User = sequelize.define('DropSchemaUser2', {}, { schema: 'other' });

    const stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
    try {
      await expect(User.drop({ schema: 'tenant' })).to.be.rejectedWith(
        /already specifies schema other/,
      );
    } finally {
      stub.restore();
    }

    expect(stub.callCount).to.eq(0);
  });
});
