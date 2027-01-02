import type { AddConstraintOptions } from '@sequelize/core';
import {
  AggregateError,
  DataTypes,
  ForeignKeyConstraintError,
  Op,
  QueryTypes,
  TimeoutError,
  UniqueConstraintError,
  UnknownConstraintError,
} from '@sequelize/core';
import type { SqliteDialect } from '@sequelize/sqlite3';
import { assert, expect } from 'chai';
import {
  createSingleTestSequelizeInstance,
  createSingleTransactionalTestSequelizeInstance,
  getTestDialect,
  sequelize,
} from '../support.js';

const queryInterface = sequelize.queryInterface;
const dialect = getTestDialect();

describe('QueryInterface#{add,show,removeConstraint}', () => {
  describe('Without schema', () => {
    const defaultSchema = sequelize.dialect.getDefaultSchema();

    beforeEach(async () => {
      await queryInterface.createTable('levels', {
        id: {
          type: DataTypes.INTEGER,
          allowNull: false,
        },
        manager_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
        },
        name: {
          type: DataTypes.STRING,
          allowNull: false,
        },
      });

      await queryInterface.createTable('actors', {
        id: {
          type: DataTypes.INTEGER,
          allowNull: false,
        },
        manager_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
        },
        name: {
          type: DataTypes.STRING,
          allowNull: false,
        },
        status: {
          type: DataTypes.STRING,
          allowNull: true,
        },
        age: {
          type: DataTypes.INTEGER,
          allowNull: false,
        },
        level_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
        },
      });
    });

    it('should throw an error if constraint type is missing', async () => {
      await expect(
        // @ts-expect-error -- intentionally missing type
        queryInterface.addConstraint('levels', {
          fields: ['roles'],
          where: { roles: ['user', 'admin', 'guest', 'moderator'] },
          name: 'check_user_roles',
        }),
      ).to.be.rejectedWith(Error, 'Constraint type must be specified through options.type');
    });

    it('should throw non existent constraints as UnknownConstraintError', async () => {
      try {
        await queryInterface.removeConstraint('levels', 'unknown__constraint__name', {
          type: 'unique',
        });
        expect.fail('Expected to throw an error');
      } catch (error) {
        let err = error;
        if (dialect === 'mssql') {
          assert(
            error instanceof AggregateError,
            'Expected error to be an instance of AggregateError',
          );
          err = error.errors.at(-1);
        } else if (dialect === 'oracle') {
          expect(error).to.be.instanceOf(UnknownConstraintError);
        } else {
          assert(
            err instanceof UnknownConstraintError,
            'Expected error to be an instance of UnknownConstraintError',
          );
          if (dialect !== 'ibmi') {
            expect(err.table).to.equal('levels');
          }

          expect(err.constraint).to.equal('unknown__constraint__name');
        }
      }
    });

    it('should add, show and delete a UNIQUE constraint', async () => {
      await queryInterface.addConstraint('actors', {
        name: 'custom_constraint_name',
        type: 'UNIQUE',
        fields: ['name', 'age'],
      });

      const constraintType = await queryInterface.showConstraints('actors', {
        constraintType: 'UNIQUE',
      });
      const constraints = constraintType.filter(
        constraint => constraint.constraintName === 'custom_constraint_name',
      );
      expect(constraints).to.have.length(1);
      expect(constraints[0]).to.deep.equal({
        ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
        constraintSchema: defaultSchema,
        constraintName: 'custom_constraint_name',
        constraintType: 'UNIQUE',
        ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
        tableSchema: defaultSchema,
        tableName: 'actors',
        columnNames: ['name', 'age'],
        ...(sequelize.dialect.supports.constraints.deferrable && {
          deferrable: 'INITIALLY_IMMEDIATE',
        }),
      });
      await queryInterface.removeConstraint('actors', 'custom_constraint_name');
      const constraintsAfterRemove = await queryInterface.showConstraints('actors', {
        constraintName: 'custom_constraint_name',
      });
      expect(constraintsAfterRemove).to.have.length(0);
    });

    it('should add, show and delete a PRIMARY & FOREIGN KEY constraint', async () => {
      await queryInterface.addConstraint('levels', {
        name: 'pk_levels',
        type: 'PRIMARY KEY',
        fields: ['id'],
      });

      await queryInterface.addConstraint('actors', {
        name: 'custom_constraint_name',
        type: 'FOREIGN KEY',
        fields: ['level_id'],
        references: {
          table: 'levels',
          field: 'id',
        },
        onDelete: 'CASCADE',
      });

      const foreignKeys = await queryInterface.showConstraints('actors', {
        columnName: 'level_id',
        constraintType: 'FOREIGN KEY',
      });
      expect(foreignKeys).to.have.length(1);
      expect(foreignKeys[0]).to.deep.equal({
        ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
        constraintSchema: defaultSchema,
        constraintName: 'custom_constraint_name',
        constraintType: 'FOREIGN KEY',
        ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
        tableSchema: defaultSchema,
        tableName: 'actors',
        columnNames: ['level_id'],
        referencedTableName: 'levels',
        referencedTableSchema: defaultSchema,
        referencedColumnNames: ['id'],
        deleteAction: 'CASCADE',
        updateAction: dialect === 'mariadb' ? 'RESTRICT' : dialect === 'sqlite3' ? '' : 'NO ACTION',
        ...(sequelize.dialect.supports.constraints.deferrable && {
          deferrable: 'INITIALLY_IMMEDIATE',
        }),
      });

      await queryInterface.removeConstraint('actors', 'custom_constraint_name');
      const fkAfterRemove = await queryInterface.showConstraints('actors', {
        constraintName: 'custom_constraint_name',
      });
      expect(fkAfterRemove).to.have.length(0);

      const primaryKeys = await queryInterface.showConstraints('levels', {
        columnName: 'id',
        constraintType: 'PRIMARY KEY',
      });
      expect(primaryKeys).to.have.length(1);
      expect(primaryKeys[0]).to.deep.equal({
        ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
        constraintSchema: defaultSchema,
        constraintName: ['mariadb', 'mysql'].includes(dialect) ? 'PRIMARY' : 'pk_levels',
        constraintType: 'PRIMARY KEY',
        ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
        tableSchema: defaultSchema,
        tableName: 'levels',
        columnNames: ['id'],
        ...(sequelize.dialect.supports.constraints.deferrable && {
          deferrable: 'INITIALLY_IMMEDIATE',
        }),
      });

      await queryInterface.removeConstraint(
        'levels',
        ['mariadb', 'mysql'].includes(dialect) ? 'PRIMARY' : 'pk_levels',
      );
      const pkAfterRemove = await queryInterface.showConstraints('levels', {
        constraintName: ['mariadb', 'mysql'].includes(dialect) ? 'PRIMARY' : 'pk_levels',
      });
      expect(pkAfterRemove).to.have.length(0);
    });

    it('should add, show and delete a composite PRIMARY & FOREIGN KEY constraint', async () => {
      await queryInterface.addConstraint('levels', {
        name: 'pk_levels',
        type: 'PRIMARY KEY',
        fields: ['id', 'manager_id'],
      });

      await queryInterface.addConstraint('actors', {
        name: 'custom_constraint_name',
        type: 'FOREIGN KEY',
        fields: ['level_id', 'manager_id'],
        references: {
          table: 'levels',
          fields: ['id', 'manager_id'],
        },
        onDelete: 'CASCADE',
      });

      const foreignKeys = await queryInterface.showConstraints('actors', {
        constraintType: 'FOREIGN KEY',
      });
      expect(foreignKeys).to.have.length(1);
      expect(foreignKeys[0]).to.deep.equal({
        ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
        constraintSchema: defaultSchema,
        constraintName: 'custom_constraint_name',
        constraintType: 'FOREIGN KEY',
        ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
        tableSchema: defaultSchema,
        tableName: 'actors',
        columnNames: ['level_id', 'manager_id'],
        referencedTableSchema: defaultSchema,
        referencedTableName: 'levels',
        referencedColumnNames: ['id', 'manager_id'],
        deleteAction: 'CASCADE',
        updateAction: dialect === 'mariadb' ? 'RESTRICT' : dialect === 'sqlite3' ? '' : 'NO ACTION',
        ...(sequelize.dialect.supports.constraints.deferrable && {
          deferrable: 'INITIALLY_IMMEDIATE',
        }),
      });

      await queryInterface.removeConstraint('actors', 'custom_constraint_name');
      const fkAfterRemove = await queryInterface.showConstraints('actors', {
        constraintName: 'custom_constraint_name',
      });
      expect(fkAfterRemove).to.have.length(0);

      const primaryKeys = await queryInterface.showConstraints('levels', {
        constraintType: 'PRIMARY KEY',
      });
      expect(primaryKeys).to.have.length(1);
      expect(primaryKeys[0]).to.deep.equal({
        ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
        constraintSchema: defaultSchema,
        constraintName: ['mariadb', 'mysql'].includes(dialect) ? 'PRIMARY' : 'pk_levels',
        constraintType: 'PRIMARY KEY',
        ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
        tableSchema: defaultSchema,
        tableName: 'levels',
        columnNames: ['id', 'manager_id'],
        ...(sequelize.dialect.supports.constraints.deferrable && {
          deferrable: 'INITIALLY_IMMEDIATE',
        }),
      });

      await queryInterface.removeConstraint(
        'levels',
        ['mariadb', 'mysql'].includes(dialect) ? 'PRIMARY' : 'pk_levels',
      );
      const pkAfterRemove = await queryInterface.showConstraints('levels', {
        constraintName: ['mariadb', 'mysql'].includes(dialect) ? 'PRIMARY' : 'pk_levels',
      });
      expect(pkAfterRemove).to.have.length(0);
    });

    if (sequelize.dialect.supports.constraints.onUpdate) {
      it('should add a FOREIGN KEY constraints with onUpdate', async () => {
        await queryInterface.addConstraint('levels', {
          name: 'pk_levels',
          type: 'PRIMARY KEY',
          fields: ['id'],
        });

        await queryInterface.addConstraint('actors', {
          name: 'custom_constraint_name',
          type: 'FOREIGN KEY',
          fields: ['level_id'],
          references: {
            table: 'levels',
            field: 'id',
          },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        });

        const constraintType = await queryInterface.showConstraints('actors', {
          columnName: 'level_id',
          constraintType: 'FOREIGN KEY',
        });
        const constraints = constraintType.filter(
          constraint => constraint.constraintName === 'custom_constraint_name',
        );
        expect(constraints).to.have.length(1);
        expect(constraints[0]).to.deep.equal({
          ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
          constraintSchema: defaultSchema,
          constraintName: 'custom_constraint_name',
          constraintType: 'FOREIGN KEY',
          ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
          tableSchema: defaultSchema,
          tableName: 'actors',
          columnNames: ['level_id'],
          referencedTableName: 'levels',
          referencedTableSchema: defaultSchema,
          referencedColumnNames: ['id'],
          deleteAction: 'CASCADE',
          updateAction: 'CASCADE',
          ...(sequelize.dialect.supports.constraints.deferrable && {
            deferrable: 'INITIALLY_IMMEDIATE',
          }),
        });
      });
    }

    if (sequelize.dialect.supports.constraints.check) {
      it('should add, show and delete a CHECK constraint', async () => {
        await queryInterface.addConstraint('actors', {
          name: 'custom_constraint_name',
          type: 'CHECK',
          fields: ['age'],
          where: {
            age: {
              [Op.gt]: 10,
            },
          },
        });

        const constraintType = await queryInterface.showConstraints('actors', {
          constraintType: 'CHECK',
        });
        if (dialect === 'postgres' || dialect === 'oracle') {
          // These dialects add a CHECK constraint for each column with not null
          expect(constraintType).to.have.length(6);
          expect(constraintType[5].constraintType).to.equal('CHECK');
        } else {
          expect(constraintType).to.have.length(1);
          expect(constraintType[0].constraintType).to.equal('CHECK');
        }

        const constraints = constraintType.filter(
          constraint => constraint.constraintName === 'custom_constraint_name',
        );
        expect(constraints).to.have.length(1);
        expect(constraints[0]).to.deep.equal({
          ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
          ...(['mssql', 'oracle'].includes(dialect) && { columnNames: ['age'] }),
          constraintSchema: defaultSchema,
          constraintName: 'custom_constraint_name',
          constraintType: 'CHECK',
          ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
          tableSchema: defaultSchema,
          tableName: 'actors',
          definition:
            dialect === 'mssql'
              ? '([age]>(10))'
              : dialect === 'db2' || dialect === 'oracle'
                ? '"age" > 10'
                : dialect === 'postgres'
                  ? '(age > 10)'
                  : ['mysql', 'sqlite3'].includes(dialect)
                    ? '(`age` > 10)'
                    : '`age` > 10',
          ...(sequelize.dialect.supports.constraints.deferrable && {
            deferrable: 'INITIALLY_IMMEDIATE',
          }),
        });

        await queryInterface.removeConstraint('actors', 'custom_constraint_name');
        const constraintsAfterRemove = await queryInterface.showConstraints('actors', {
          constraintName: 'custom_constraint_name',
        });
        expect(constraintsAfterRemove).to.have.length(0);
      });
    }

    if (sequelize.dialect.supports.constraints.default) {
      it('should add, show and delete a DEFAULT constraints', async () => {
        await queryInterface.addConstraint('actors', {
          name: 'custom_constraint_name',
          type: 'DEFAULT',
          fields: ['status'],
          defaultValue: 'active',
        });

        const constraintType = await queryInterface.showConstraints('actors', {
          columnName: 'status',
          constraintType: 'DEFAULT',
        });
        const constraints = constraintType.filter(
          constraint => constraint.constraintName === 'custom_constraint_name',
        );
        expect(constraints).to.have.length(1);
        expect(constraints[0]).to.deep.equal({
          ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
          constraintSchema: defaultSchema,
          constraintName: 'custom_constraint_name',
          constraintType: 'DEFAULT',
          ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
          tableSchema: defaultSchema,
          tableName: 'actors',
          columnNames: ['status'],
          definition: dialect === 'mssql' ? `(N'active')` : `DEFAULT 'active'`,
          ...(sequelize.dialect.supports.constraints.deferrable && {
            deferrable: 'INITIALLY_IMMEDIATE',
          }),
        });

        await queryInterface.removeConstraint('actors', 'custom_constraint_name');
        const constraintsAfterRemove = await queryInterface.showConstraints('actors', {
          constraintName: 'custom_constraint_name',
        });
        expect(constraintsAfterRemove).to.have.length(0);
      });
    }
  });

  // SQLite adds and removes constraints by recreating the table.
  if (dialect === 'sqlite3') {
    describe('on a table with indexes and referencing rows', () => {
      const uniqueConstraint: AddConstraintOptions = {
        name: 'unique_name',
        type: 'UNIQUE',
        fields: ['name'],
      };

      async function createTables(instance = sequelize) {
        await instance.queryInterface.createTable('levels', {
          id: { type: DataTypes.INTEGER, primaryKey: true },
          name: DataTypes.STRING,
          rank: DataTypes.INTEGER,
          code: DataTypes.STRING,
        });
        await instance.queryInterface.addIndex('levels', ['rank'], { name: 'levels_rank' });
        await instance.queryInterface.addIndex('levels', ['code'], {
          name: 'levels_code',
          unique: true,
        });
        await instance.queryInterface.createTable('actors', {
          id: { type: DataTypes.INTEGER, primaryKey: true },
          level_id: {
            type: DataTypes.INTEGER,
            references: { table: 'levels', key: 'id' },
            onDelete: 'CASCADE',
          },
        });
      }

      async function insertRows(instance = sequelize) {
        await instance.queryInterface.bulkInsert('levels', [
          { id: 1, name: 'L1', rank: 1, code: 'A' },
        ]);
        await instance.queryInterface.bulkInsert('actors', [{ id: 1, level_id: 1 }]);
      }

      async function expectTablesToBeIntact(instance = sequelize) {
        const actors = await instance.query('SELECT * FROM actors', { type: QueryTypes.SELECT });
        expect(actors).to.deep.equal([{ id: 1, level_id: 1 }]);

        const indexes = await instance.queryInterface.showIndex('levels');
        expect(
          indexes
            .filter(index => !index.name.startsWith('sqlite_autoindex_'))
            .map(({ name, unique }) => ({ name, unique })),
        ).to.have.deep.members([
          { name: 'levels_rank', unique: false },
          { name: 'levels_code', unique: true },
        ]);
      }

      it('keeps the referencing rows and the indexes when adding a constraint', async () => {
        await createTables();
        await insertRows();

        await queryInterface.addConstraint('levels', uniqueConstraint);

        await expectTablesToBeIntact();
      });

      it('keeps the referencing rows and the indexes when removing a constraint', async () => {
        await createTables();
        await queryInterface.addConstraint('levels', uniqueConstraint);
        await insertRows();

        await queryInterface.removeConstraint('levels', 'unique_name');

        await expectTablesToBeIntact();
        expect(
          await queryInterface.showConstraints('levels', { constraintType: 'UNIQUE' }),
        ).to.deep.equal([]);
      });

      it('supports the connection option', async () => {
        await createTables();
        await insertRows();

        await sequelize.withConnection(async connection => {
          await queryInterface.addConstraint('levels', { ...uniqueConstraint, connection });
          await queryInterface.removeConstraint('levels', 'unique_name', { connection });
          await queryInterface.changeColumn('levels', 'name', DataTypes.TEXT, { connection });
        });

        await expectTablesToBeIntact();
      });

      it('does not change the table if the rows violate the new constraint', async () => {
        await createTables();
        await insertRows();
        await queryInterface.bulkInsert('levels', [{ id: 2, name: 'L1', rank: 2, code: 'B' }]);

        await expect(queryInterface.addConstraint('levels', uniqueConstraint)).to.be.rejectedWith(
          UniqueConstraintError,
        );
        await expect(
          sequelize.withConnection(async connection =>
            queryInterface.addConstraint('levels', { ...uniqueConstraint, connection }),
          ),
        ).to.be.rejectedWith(UniqueConstraintError);

        await expectTablesToBeIntact();
        const tables = await queryInterface.listTables();
        expect(tables.map(table => table.tableName)).to.have.members(['levels', 'actors']);
      });

      it('describes the violations if the rows violate a new foreign key', async () => {
        await createTables();
        await insertRows();

        await expect(
          queryInterface.addConstraint('levels', {
            name: 'levels_code_fkey',
            type: 'FOREIGN KEY',
            fields: ['code'],
            references: { table: 'actors', field: 'id' },
          }),
        ).to.be.rejectedWith(ForeignKeyConstraintError, 'Foreign key violations detected');

        await expectTablesToBeIntact();
      });

      it('does not enable foreign keys if they are disabled', async () => {
        const instance = createSingleTestSequelizeInstance<SqliteDialect>({ foreignKeys: false });
        await createTables(instance);
        await insertRows(instance);
        await instance.queryInterface.bulkInsert('actors', [{ id: 2, level_id: 404 }]);

        await instance.queryInterface.addConstraint('actors', {
          name: 'unique_level',
          type: 'UNIQUE',
          fields: ['level_id'],
        });
        await instance.queryInterface.changeColumn('actors', 'level_id', DataTypes.SMALLINT);

        expect(
          await instance.query('PRAGMA foreign_keys', { type: QueryTypes.SELECT }),
        ).to.deep.equal([{ foreign_keys: 0 }]);
      });

      for (const method of ['addConstraint', 'changeColumn'] as const) {
        it(`uses a single connection for ${method}`, async () => {
          const instance = await createSingleTransactionalTestSequelizeInstance(sequelize, {
            pool: { max: 2, idle: 30_000 },
          });
          await createTables(instance);
          await insertRows(instance);

          // Only one connection is free until foreign keys are disabled. The next request for a connection
          // then gets that one, and the queries that follow can only get the other one.
          const done = Promise.withResolvers<void>();
          const foreignKeysOff = Promise.withResolvers<void>();
          let otherQuery: Promise<unknown> | undefined;
          instance.hooks.addListener('afterQuery', (_options, query) => {
            if (query.sql === 'PRAGMA foreign_keys = OFF' && !otherQuery) {
              otherQuery = instance.withConnection(async () => {
                foreignKeysOff.resolve();
                await done.promise;
              });
            }
          });
          const reserved = instance.withConnection(async () => foreignKeysOff.promise);

          try {
            if (method === 'addConstraint') {
              await instance.queryInterface.addConstraint('levels', uniqueConstraint);
            } else {
              await instance.queryInterface.changeColumn('levels', 'name', DataTypes.TEXT);
            }
          } finally {
            foreignKeysOff.resolve();
            done.resolve();
            await Promise.all([reserved, otherQuery]);
          }

          expect(otherQuery).to.not.equal(undefined);
          await expectTablesToBeIntact(instance);
          await instance.withConnection(async connection1 => {
            await instance.withConnection(async connection2 => {
              for (const connection of [connection1, connection2]) {
                expect(
                  // eslint-disable-next-line no-await-in-loop -- one query at a time is enough
                  await instance.query('PRAGMA foreign_keys', {
                    connection,
                    type: QueryTypes.SELECT,
                  }),
                ).to.deep.equal([{ foreign_keys: 1 }]);
              }
            });
          });
        });
      }

      for (const method of ['addConstraint', 'changeColumn'] as const) {
        it(`keeps an index that another connection adds during ${method}`, async () => {
          const instance = await createSingleTransactionalTestSequelizeInstance(sequelize);
          await createTables(instance);

          let indexCount = 0;
          instance.hooks.addListener('afterQuery', async (_options, query) => {
            if (query.sql.startsWith('SAVEPOINT')) {
              indexCount++;
              await instance.queryInterface.addIndex('levels', ['name'], { name: 'levels_name' });
            }
          });

          if (method === 'addConstraint') {
            await instance.queryInterface.addConstraint('levels', uniqueConstraint);
          } else {
            await instance.queryInterface.changeColumn('levels', 'name', DataTypes.TEXT);
          }

          expect(indexCount).to.equal(1);
          const indexes = await instance.queryInterface.showIndex('levels');
          expect(indexes.map(index => index.name)).to.include('levels_name');
        });
      }

      it('does not keep the database locked if the change cannot be committed', async () => {
        const instance = await createSingleTransactionalTestSequelizeInstance(sequelize, {
          retry: { max: 1 },
        });
        await createTables(instance);
        await insertRows(instance);

        const reader = await instance.startUnmanagedTransaction();
        try {
          await instance.query('SELECT * FROM actors', { transaction: reader });
          await expect(
            instance.queryInterface.addConstraint('levels', uniqueConstraint),
          ).to.be.rejectedWith(TimeoutError);
        } finally {
          await reader.rollback();
        }

        await instance.queryInterface.addConstraint('levels', uniqueConstraint);
        await expectTablesToBeIntact(instance);
      });

      it('does not roll back the transaction of a connection if the change fails', async () => {
        await createTables();
        await insertRows();

        await sequelize.withConnection(async connection => {
          await sequelize.query('BEGIN', { connection });
          await sequelize.query("INSERT INTO levels VALUES (2, 'L1', 2, 'B')", { connection });
          await expect(
            queryInterface.addConstraint('levels', { ...uniqueConstraint, connection }),
          ).to.be.rejectedWith(UniqueConstraintError);
          await sequelize.query('COMMIT', { connection });
        });

        const levels = await sequelize.query('SELECT id FROM levels', { type: QueryTypes.SELECT });
        expect(levels).to.deep.equal([{ id: 1 }, { id: 2 }]);
      });

      it('supports parallel calls', async () => {
        const instance = await createSingleTransactionalTestSequelizeInstance(sequelize);
        await createTables(instance);
        await insertRows(instance);

        await Promise.all([
          instance.queryInterface.addConstraint('levels', uniqueConstraint),
          instance.queryInterface.addConstraint('actors', {
            name: 'unique_level',
            type: 'UNIQUE',
            fields: ['level_id'],
          }),
        ]);

        await expectTablesToBeIntact(instance);
      });

      it('checks foreign keys when syncing cyclic models with the alter option', async () => {
        const instance = await createSingleTransactionalTestSequelizeInstance(sequelize, {
          pool: { max: 1, idle: 30_000 },
        });
        await instance.query('CREATE TABLE `Users` (`id` INTEGER PRIMARY KEY, `postId` INTEGER)');
        await instance.query('CREATE TABLE `Posts` (`id` INTEGER PRIMARY KEY, `userId` INTEGER)');
        await instance.query('INSERT INTO `Posts` VALUES (1, 404)');

        const User = instance.define('User', {}, { timestamps: false });
        const Post = instance.define('Post', {}, { timestamps: false });
        User.hasMany(Post, { foreignKey: 'userId' });
        User.belongsTo(Post, { as: 'pinnedPost', foreignKey: 'postId' });

        await expect(instance.sync({ alter: true })).to.be.rejectedWith(
          ForeignKeyConstraintError,
          'Foreign key violations detected',
        );
      });

      it('keeps the referencing rows when syncing models with the alter option', async () => {
        const Team = sequelize.define('Team', {});
        const User = sequelize.define('User', {});
        const Post = sequelize.define('Post', {});
        const Comment = sequelize.define('Comment', {});
        Team.hasMany(User, { foreignKey: 'teamId' });
        User.hasMany(Post, { foreignKey: { name: 'userId', onDelete: 'CASCADE' } });
        User.hasMany(Comment, { foreignKey: 'userId' });

        await sequelize.sync();
        const team = await Team.create();
        const user = await User.create({ teamId: team.get('id') });
        await Post.create({ userId: user.get('id') });
        await Comment.create({ userId: user.get('id') });

        await sequelize.sync({ alter: true });

        expect(await Post.count()).to.equal(1);
        const comment = await Comment.findOne({ rejectOnEmpty: true });
        expect(comment.get('userId')).to.equal(user.get('id'));
      });
    });
  }

  if (sequelize.dialect.supports.schemas) {
    describe('With schema', () => {
      const schema = 'archive';

      beforeEach(async () => {
        await queryInterface.createSchema(schema);

        await queryInterface.createTable(
          {
            tableName: 'levels',
            schema,
          },
          {
            id: {
              type: DataTypes.INTEGER,
              allowNull: false,
            },
            manager_id: {
              type: DataTypes.INTEGER,
              allowNull: false,
            },
            name: {
              type: DataTypes.STRING,
              allowNull: false,
            },
          },
        );

        await queryInterface.createTable(
          {
            tableName: 'actors',
            schema,
          },
          {
            id: {
              type: DataTypes.INTEGER,
              allowNull: false,
            },
            manager_id: {
              type: DataTypes.INTEGER,
              allowNull: false,
            },
            name: {
              type: DataTypes.STRING,
              allowNull: false,
            },
            status: {
              type: DataTypes.STRING,
              allowNull: true,
            },
            age: {
              type: DataTypes.INTEGER,
              allowNull: false,
            },
            level_id: {
              type: DataTypes.INTEGER,
              allowNull: false,
            },
          },
        );

        await queryInterface.addConstraint(
          { tableName: 'levels', schema },
          {
            name: 'pk_levels',
            type: 'PRIMARY KEY',
            fields: ['id'],
          },
        );

        await queryInterface.addConstraint(
          { tableName: 'actors', schema },
          {
            name: 'custom_constraint_name',
            type: 'FOREIGN KEY',
            fields: ['level_id'],
            references: {
              table: { tableName: 'levels', schema },
              field: 'id',
            },
            onDelete: 'CASCADE',
          },
        );
      });

      it('should add, show and delete a PRIMARY & FOREIGN KEY constraint', async () => {
        const foreignKeys = await queryInterface.showConstraints(
          { tableName: 'actors', schema },
          { columnName: 'level_id', constraintType: 'FOREIGN KEY' },
        );
        expect(foreignKeys).to.have.length(1);
        expect(foreignKeys[0]).to.deep.equal({
          ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
          constraintSchema: schema,
          constraintName: 'custom_constraint_name',
          constraintType: 'FOREIGN KEY',
          ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
          tableSchema: schema,
          tableName: 'actors',
          columnNames: ['level_id'],
          referencedTableSchema: schema,
          referencedTableName: 'levels',
          referencedColumnNames: ['id'],
          deleteAction: 'CASCADE',
          updateAction:
            dialect === 'mariadb' ? 'RESTRICT' : dialect === 'sqlite3' ? '' : 'NO ACTION',
          ...(sequelize.dialect.supports.constraints.deferrable && {
            deferrable: 'INITIALLY_IMMEDIATE',
          }),
        });

        await queryInterface.removeConstraint(
          { tableName: 'actors', schema },
          'custom_constraint_name',
        );
        const fkAfterRemove = await queryInterface.showConstraints(
          { tableName: 'actors', schema },
          { constraintName: 'custom_constraint_name' },
        );
        expect(fkAfterRemove).to.have.length(0);

        const primaryKeys = await queryInterface.showConstraints(
          { tableName: 'levels', schema },
          { columnName: 'id', constraintType: 'PRIMARY KEY' },
        );
        expect(primaryKeys).to.have.length(1);
        expect(primaryKeys[0]).to.deep.equal({
          ...(sequelize.dialect.supports.multiDatabases && { constraintCatalog: 'sequelize_test' }),
          constraintSchema: schema,
          constraintName: ['mariadb', 'mysql'].includes(dialect) ? 'PRIMARY' : 'pk_levels',
          constraintType: 'PRIMARY KEY',
          ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
          tableSchema: schema,
          tableName: 'levels',
          columnNames: ['id'],
          ...(sequelize.dialect.supports.constraints.deferrable && {
            deferrable: 'INITIALLY_IMMEDIATE',
          }),
        });

        await queryInterface.removeConstraint(
          { tableName: 'levels', schema },
          ['mariadb', 'mysql'].includes(dialect) ? 'PRIMARY' : 'pk_levels',
        );
        const pkAfterRemove = await queryInterface.showConstraints(
          { tableName: 'levels', schema },
          { constraintName: ['mariadb', 'mysql'].includes(dialect) ? 'PRIMARY' : 'pk_levels' },
        );
        expect(pkAfterRemove).to.have.length(0);
      });

      describe('when tables are present in different schemas', () => {
        beforeEach(async () => {
          await queryInterface.createTable(
            {
              tableName: 'levels',
            },
            {
              id: {
                type: DataTypes.INTEGER,
                allowNull: false,
                primaryKey: true,
              },
              name: {
                type: DataTypes.STRING,
                allowNull: false,
              },
            },
          );

          await queryInterface.createTable(
            {
              tableName: 'actors',
            },
            {
              id: {
                type: DataTypes.INTEGER,
                allowNull: false,
              },
              name: {
                type: DataTypes.STRING,
                allowNull: false,
              },
              level_id: {
                type: DataTypes.INTEGER,
                allowNull: false,
              },
            },
          );

          await queryInterface.addConstraint(
            { tableName: 'actors' },
            {
              name: 'custom_constraint_name',
              type: 'FOREIGN KEY',
              fields: ['level_id'],
              references: {
                table: { tableName: 'levels' },
                field: 'id',
              },
              onDelete: 'CASCADE',
            },
          );
        });

        it('should show only foreign key constraints for the table in the right schema', async () => {
          const foreignKeys = await queryInterface.showConstraints(
            { tableName: 'actors', schema },
            { columnName: 'level_id', constraintType: 'FOREIGN KEY' },
          );

          expect(foreignKeys).to.have.length(1);
          expect(foreignKeys[0]).to.deep.equal({
            ...(sequelize.dialect.supports.multiDatabases && {
              constraintCatalog: 'sequelize_test',
            }),
            constraintSchema: schema,
            constraintName: 'custom_constraint_name',
            constraintType: 'FOREIGN KEY',
            ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
            tableSchema: schema,
            tableName: 'actors',
            columnNames: ['level_id'],
            referencedTableSchema: schema,
            referencedTableName: 'levels',
            referencedColumnNames: ['id'],
            deleteAction: 'CASCADE',
            updateAction:
              dialect === 'mariadb' ? 'RESTRICT' : dialect === 'sqlite3' ? '' : 'NO ACTION',
            ...(sequelize.dialect.supports.constraints.deferrable && {
              deferrable: 'INITIALLY_IMMEDIATE',
            }),
          });
        });

        it('should show only foreign key constraints for the table in the default schema', async () => {
          const foreignKeys = await queryInterface.showConstraints('actors', {
            columnName: 'level_id',
            constraintType: 'FOREIGN KEY',
          });

          expect(foreignKeys).to.have.length(1);
          expect(foreignKeys[0]).to.deep.equal({
            ...(sequelize.dialect.supports.multiDatabases && {
              constraintCatalog: 'sequelize_test',
            }),
            constraintSchema: sequelize.dialect.getDefaultSchema(),
            constraintName: 'custom_constraint_name',
            constraintType: 'FOREIGN KEY',
            ...(sequelize.dialect.supports.multiDatabases && { tableCatalog: 'sequelize_test' }),
            tableSchema: sequelize.dialect.getDefaultSchema(),
            tableName: 'actors',
            columnNames: ['level_id'],
            referencedTableSchema: sequelize.dialect.getDefaultSchema(),
            referencedTableName: 'levels',
            referencedColumnNames: ['id'],
            deleteAction: 'CASCADE',
            updateAction:
              dialect === 'mariadb' ? 'RESTRICT' : dialect === 'sqlite3' ? '' : 'NO ACTION',
            ...(sequelize.dialect.supports.constraints.deferrable && {
              deferrable: 'INITIALLY_IMMEDIATE',
            }),
          });
        });
      });
    });
  }
});
