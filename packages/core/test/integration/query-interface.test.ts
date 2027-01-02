import type { Transaction } from '@sequelize/core';
import {
  col,
  DatabaseError,
  DataTypes,
  fn,
  literal,
  QueryTypes,
  TransactionType,
  UniqueConstraintError,
} from '@sequelize/core';
import { expect } from 'chai';
import uniq from 'lodash/uniq.js';
import semver from 'semver';
import { getTestDialect, sequelize } from './support.js';

const { dialect, queryInterface } = sequelize;
const dialectName = getTestDialect();

describe('QueryInterface#dropAllSchemas', () => {
  if (!dialect.supports.schemas) {
    return;
  }

  it('should drop all schema', async () => {
    await queryInterface.dropAllSchemas({
      skip: [dialect.getDefaultSchema(), 'sequelize_test'],
    });
    const schemaNames = await queryInterface.listSchemas();
    await queryInterface.createSchema('newSchema');
    const newSchemaNames = await queryInterface.listSchemas();

    expect(newSchemaNames).to.have.length(schemaNames.length + 1);
  });
});

describe('QueryInterface#dropAllTables', () => {
  it('should drop all tables', async () => {
    await queryInterface.dropAllTables();
    const tableNames = await queryInterface.listTables();
    expect(tableNames).to.be.empty;

    await queryInterface.createTable('table', { name: DataTypes.STRING });
    const tableNames1 = await queryInterface.listTables();
    expect(tableNames1).to.have.length(1);

    await queryInterface.dropAllTables();
    const tableNames2 = await queryInterface.listTables();
    expect(tableNames2).to.be.empty;
  });

  it('should be able to skip given tables', async () => {
    await queryInterface.createTable('skipme', {
      name: DataTypes.STRING,
    });
    await queryInterface.dropAllTables({ skip: ['skipme'] });
    const result = await queryInterface.listTables();
    const tableNames = result.map(v => v.tableName);

    expect(tableNames).to.contain('skipme');
  });

  it('should be able to drop a foreign key', async () => {
    await queryInterface.dropAllTables();

    const tableNames = await queryInterface.listTables();
    expect(tableNames).to.be.empty;

    await queryInterface.createTable('users', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
    });
    await queryInterface.createTable('level', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
    });
    await queryInterface.addColumn('users', 'level_id', {
      type: DataTypes.INTEGER,
      references: {
        table: 'level',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    const tableNames1 = await queryInterface.listTables();
    expect(tableNames1).to.have.length(2);

    await queryInterface.dropAllTables();

    const tableNames2 = await queryInterface.listTables();
    expect(tableNames2).to.be.empty;
  });
});

describe('QueryInterface#{add,show,remove}Index', () => {
  beforeEach(async () => {
    await queryInterface.dropTable('Group');
    await queryInterface.createTable('Group', {
      username: DataTypes.STRING,
      isAdmin: DataTypes.BOOLEAN,
      from: DataTypes.STRING,
    });
  });

  it('adds, reads and removes an index to the table', async () => {
    await queryInterface.addIndex('Group', ['username', 'isAdmin']);
    let indexes = await queryInterface.showIndex('Group');
    let indexColumns = uniq(indexes.map(index => index.name));
    expect(indexColumns).to.include('group_username_is_admin');
    await queryInterface.removeIndex('Group', ['username', 'isAdmin']);
    indexes = await queryInterface.showIndex('Group');
    indexColumns = uniq(indexes.map(index => index.name));
    expect(indexColumns).to.be.empty;
  });

  if (dialect.supports.schemas) {
    it('works with schemas', async () => {
      await sequelize.createSchema('schema');
      await queryInterface.createTable(
        { tableName: 'table', schema: 'schema' },
        {
          name: {
            type: DataTypes.STRING,
          },
          isAdmin: {
            type: DataTypes.STRING,
          },
        },
      );
      await queryInterface.addIndex({ schema: 'schema', tableName: 'table' }, ['name', 'isAdmin']);
      const indexes = await queryInterface.showIndex({
        schema: 'schema',
        tableName: 'table',
      });
      expect(indexes.length).to.eq(1);
      expect(indexes[0].name).to.eq('table_name_is_admin');
    });
  }

  it('does not fail on reserved keywords', async () => {
    await queryInterface.addIndex('Group', ['from']);
  });

  if (dialect.supports.index.functionBased) {
    const expressions = {
      'a function': fn('lower', col('username')),
      'a literal with newlines': literal(`(
        CASE ${dialect.queryGenerator.quoteIdentifier('username')}
          WHEN 'foo' THEN 'bar'
          ELSE 'baz'
        END
      )`),
    };

    for (const [name, expression] of Object.entries(expressions)) {
      it(`adds, reads and removes an index on ${name}`, async () => {
        await queryInterface.addIndex('Group', { name: 'group_expression', fields: [expression] });
        const indexes = await queryInterface.showIndex('Group');
        expect(indexes.map(index => index.name)).to.deep.equal(['group_expression']);

        await queryInterface.removeIndex('Group', 'group_expression');
        expect(await queryInterface.showIndex('Group')).to.be.empty;
      });
    }
  }
});

describe('QueryInterface#renameColumn', () => {
  if (dialectName === 'ibmi') {
    return;
  }

  it('rename a simple column', async () => {
    const Users = sequelize.define(
      '_Users',
      {
        username: DataTypes.STRING,
      },
      { freezeTableName: true },
    );

    await Users.sync({ force: true });
    await queryInterface.renameColumn('_Users', 'username', 'pseudo');
    const table = await queryInterface.describeTable('_Users');
    expect(table).to.have.property('pseudo');
    expect(table).to.not.have.property('username');
  });

  if (dialect.supports.schemas) {
    it('works with schemas', async () => {
      await sequelize.createSchema('archive');
      const Users = sequelize.define(
        'User',
        {
          username: DataTypes.STRING,
        },
        {
          tableName: 'Users',
          schema: 'archive',
        },
      );
      await Users.sync({ force: true });
      await queryInterface.renameColumn(
        {
          schema: 'archive',
          tableName: 'Users',
        },
        'username',
        'pseudo',
      );
      const table = await queryInterface.describeTable({
        schema: 'archive',
        tableName: 'Users',
      });
      expect(table).to.have.property('pseudo');
      expect(table).to.not.have.property('username');
    });
  }

  it('rename a column non-null without default value', async () => {
    const Users = sequelize.define(
      '_Users',
      {
        username: {
          type: DataTypes.STRING,
          allowNull: false,
        },
      },
      { freezeTableName: true },
    );

    await Users.sync({ force: true });
    await queryInterface.renameColumn('_Users', 'username', 'pseudo');
    const table = await queryInterface.describeTable('_Users');
    expect(table).to.have.property('pseudo');
    expect(table).to.not.have.property('username');
  });

  it('rename a boolean column non-null without default value', async () => {
    const Users = sequelize.define(
      '_Users',
      {
        active: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        },
      },
      { freezeTableName: true },
    );

    await Users.sync({ force: true });
    await queryInterface.renameColumn('_Users', 'active', 'enabled');
    const table = await queryInterface.describeTable('_Users');
    expect(table).to.have.property('enabled');
    expect(table).to.not.have.property('active');
  });

  if (dialectName !== 'db2') {
    // Db2 does not allow rename of a primary key column
    it('renames a column primary key autoIncrement column', async () => {
      const Fruits = sequelize.define(
        'Fruit',
        {
          fruitId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true,
          },
        },
        { freezeTableName: true },
      );

      await Fruits.sync({ force: true });
      await queryInterface.renameColumn('Fruit', 'fruitId', 'fruit_id');
      const table = await queryInterface.describeTable('Fruit');
      expect(table).to.have.property('fruit_id');
      expect(table).to.not.have.property('fruitId');
    });
  }

  it('shows a reasonable error message when column is missing', async () => {
    const Users = sequelize.define(
      '_Users',
      {
        username: DataTypes.STRING,
      },
      { freezeTableName: true },
    );

    await Users.sync({ force: true });
    await expect(queryInterface.renameColumn('_Users', 'email', 'pseudo')).to.be.rejectedWith(
      "Table _Users doesn't have the column email",
    );
  });

  if (['postgres', 'sqlite3'].includes(dialectName)) {
    describe('with a partial unique index', () => {
      beforeEach(async () => {
        await queryInterface.createTable('items', {
          id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
          code: { type: DataTypes.STRING, allowNull: false },
          active: { type: DataTypes.INTEGER, allowNull: false },
          price: DataTypes.INTEGER,
        });
      });

      async function expectPartialUniqueIndex({ active = 'active', code = 'code' }) {
        await queryInterface.bulkInsert('items', [
          { [code]: 'a', [active]: 0 },
          { [code]: 'a', [active]: 0 },
          { [code]: 'a', [active]: 1 },
        ]);
        await expect(
          queryInterface.bulkInsert('items', [{ [code]: 'a', [active]: 1 }]),
        ).to.be.rejectedWith(UniqueConstraintError);
      }

      for (const columnName of ['price', 'code', 'active']) {
        it(`keeps the index when renaming the column "${columnName}"`, async () => {
          await queryInterface.addIndex('items', ['code'], {
            unique: true,
            where: { active: 1 },
          });

          await queryInterface.renameColumn('items', columnName, 'renamed');

          await expectPartialUniqueIndex({ [columnName]: 'renamed' });
        });
      }

      if (dialectName === 'sqlite3') {
        it('uses the transaction of the caller', async () => {
          await sequelize.transaction(
            { type: TransactionType.IMMEDIATE },
            async (transaction: Transaction) => {
              await queryInterface.renameColumn('items', 'price', 'renamed', {
                transaction,
              });
            },
          );

          expect(await queryInterface.describeTable('items')).to.have.property('renamed');
        });

        it('uses the connection of the caller', async () => {
          await sequelize.withConnection(async connection => {
            await sequelize.queryRaw('BEGIN IMMEDIATE', { connection });
            await queryInterface.renameColumn('items', 'price', 'renamed', { connection });
            await sequelize.queryRaw('COMMIT', { connection });
          });

          expect(await queryInterface.describeTable('items')).to.have.property('renamed');
        });

        it('rolls back on the connection of the caller if an index cannot be recreated', async () => {
          await queryInterface.addIndex('items', ['code'], {
            unique: true,
            where: { active: 1 },
          });

          await sequelize.withConnection(async connection => {
            await sequelize.queryRaw('BEGIN', { connection });
            await expect(
              queryInterface.renameColumn('items', 'price', 'code', { connection }),
            ).to.be.rejectedWith(DatabaseError, 'duplicate column name');
            await sequelize.queryRaw('COMMIT', { connection });
          });

          expect(await queryInterface.describeTable('items')).to.have.property('price');
          await expectPartialUniqueIndex({});
        });

        it('only renames references to the column in the index', async () => {
          await sequelize.queryRaw(
            `CREATE UNIQUE INDEX active ON items (code COLLATE nocase) WHERE ACTIVE = 1 AND code <> 'active'`,
          );

          await queryInterface.renameColumn('items', 'active', 'nocase');

          const [index] = await queryInterface.showIndex('items');
          expect(index.name).to.equal('active');
          await expectPartialUniqueIndex({ active: 'nocase' });
          await queryInterface.bulkInsert('items', [
            { code: 'active', nocase: 1 },
            { code: 'active', nocase: 1 },
          ]);
        });
      }
    });
  }

  if (dialectName === 'mysql' || dialectName === 'mariadb') {
    describe('column definition', () => {
      beforeEach(function () {
        if (dialectName === 'mariadb' && semver.lt(sequelize.getDatabaseVersion(), '10.5.2')) {
          this.skip();
        }
      });

      it('preserves generated columns when renaming them', async () => {
        await sequelize.queryRaw(
          'CREATE TABLE `generated_users` (' +
            '`first_name` VARCHAR(255), ' +
            '`last_name` VARCHAR(255), ' +
            "`full_name` VARCHAR(511) GENERATED ALWAYS AS (CONCAT(`first_name`, ' ', `last_name`)) STORED, " +
            '`initials` VARCHAR(2) GENERATED ALWAYS AS (CONCAT(LEFT(`first_name`, 1), LEFT(`last_name`, 1))) VIRTUAL' +
            ')',
        );

        try {
          await queryInterface.renameColumn('generated_users', 'full_name', 'display_name');
          await queryInterface.renameColumn('generated_users', 'initials', 'monogram');

          const columns = await sequelize.queryRaw<{ extra: string; generationExpression: string }>(
            'SELECT COLUMN_NAME AS columnName, EXTRA AS extra, ' +
              'GENERATION_EXPRESSION AS generationExpression ' +
              'FROM INFORMATION_SCHEMA.COLUMNS ' +
              "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'generated_users' " +
              "AND COLUMN_NAME IN ('display_name', 'monogram') " +
              'ORDER BY COLUMN_NAME',
            { type: QueryTypes.SELECT },
          );

          expect(columns).to.have.lengthOf(2);
          const [displayName, monogram] = columns;
          expect(displayName.extra).to.include('STORED GENERATED');
          expect(displayName.generationExpression).to.not.be.empty;
          expect(monogram.extra).to.include('VIRTUAL GENERATED');
          expect(monogram.generationExpression).to.not.be.empty;
        } finally {
          await queryInterface.dropTable('generated_users');
        }
      });

      it('renames a column with a CURRENT_TIMESTAMP default', async () => {
        await sequelize.queryRaw(
          'CREATE TABLE `_Users` (`username` VARCHAR(255), `registeredAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)',
        );
        await queryInterface.renameColumn('_Users', 'registeredAt', 'joinedAt');
        await queryInterface.insert(null, '_Users', { username: 'swen' });

        const [user] = (await queryInterface.select(null, '_Users', {})) as Array<{
          joinedAt: string;
        }>;
        expect(new Date(user.joinedAt).getFullYear()).to.be.greaterThan(2000);
      });
    });
  }
});

describe('QueryInterface#addColumn', () => {
  beforeEach(async () => {
    await queryInterface.createTable('users', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
    });
  });

  it('should be able to add a foreign key reference', async () => {
    await queryInterface.createTable('level', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
    });
    await queryInterface.addColumn('users', 'level_id', {
      type: DataTypes.INTEGER,
      references: {
        table: 'level',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });
    const table = await queryInterface.describeTable('users');
    expect(table).to.have.property('level_id');
  });

  it('addColumn expected error', async () => {
    await queryInterface.createTable('level2', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
    });

    const testArgs = async (...args: unknown[]) =>
      // @ts-expect-error -- testing invalid arguments
      expect(queryInterface.addColumn(...args)).to.be.rejectedWith(
        Error,
        'addColumn takes at least 3 arguments (table, attribute name, attribute definition)',
      );

    await testArgs('users', 'level_id');
    await testArgs(null, 'level_id');
    await testArgs('users', null, {});
  });

  if (dialect.supports.schemas) {
    it('should work with schemas', async () => {
      await sequelize.createSchema('archive');
      await queryInterface.createTable(
        { tableName: 'users', schema: 'archive' },
        {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
        },
      );
      await queryInterface.addColumn({ tableName: 'users', schema: 'archive' }, 'level_id', {
        type: DataTypes.INTEGER,
      });
      const table = await queryInterface.describeTable({
        tableName: 'users',
        schema: 'archive',
      });
      expect(table).to.have.property('level_id');
    });
  }

  // TIMESTAMP is a synonym of ROWVERSION in SQL Server
  if (dialectName !== 'mssql') {
    it('allows inserting NULL in a nullable TIMESTAMP column', async () => {
      await queryInterface.addColumn('users', 'verifiedAt', {
        type: 'TIMESTAMP',
        allowNull: true,
      });
      await queryInterface.insert(null, 'users', { verifiedAt: null });

      const [user] = (await queryInterface.select(null, 'users', {})) as Array<{
        verifiedAt: Date | null;
      }>;
      expect(user.verifiedAt).to.equal(null);
    });
  }

  // Db2 does not support enums in alter column
  if (dialectName !== 'db2') {
    it('should work with enums (1)', async () => {
      await queryInterface.addColumn(
        'users',
        'someEnum',
        DataTypes.ENUM('value1', 'value2', 'value3'),
      );
    });

    it('should work with enums (2)', async () => {
      await queryInterface.addColumn('users', 'someOtherEnum', {
        type: DataTypes.ENUM(['value1', 'value2', 'value3']),
      });
    });
  }

  if (dialect.supports.dataTypes.ARRAY) {
    it('should be able to add a column of type of array of enums', async () => {
      await queryInterface.addColumn('users', 'tags', {
        allowNull: false,
        type: DataTypes.ARRAY(DataTypes.ENUM('Value1', 'Value2', 'Value3')),
      });
      const result = await queryInterface.describeTable('users');
      expect(result).to.have.property('tags');
      expect(result.tags.type).to.equal('ARRAY');
      expect(result.tags.allowNull).to.be.false;
    });
  }
});
