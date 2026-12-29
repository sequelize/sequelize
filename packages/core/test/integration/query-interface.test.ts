import type { AbstractQueryInterface, Sequelize, Transaction } from '@sequelize/core';
import {
  DatabaseError,
  DataTypes,
  QueryTypes,
  TransactionType,
  UniqueConstraintError,
} from '@sequelize/core';
import { expect } from 'chai';
import uniq from 'lodash/uniq';
import semver from 'semver';
import sinon from 'sinon';
import * as Support from './support';

const dialectName = Support.getTestDialect();
const dialect = Support.sequelize.dialect;

describe('QueryInterface', () => {
  beforeEach(function () {
    this.queryInterface = this.sequelize.queryInterface;
  });

  describe('dropAllSchema', () => {
    if (!dialect.supports.schemas) {
      return;
    }

    it('should drop all schema', async function () {
      await this.queryInterface.dropAllSchemas({
        skip: [this.sequelize.options.replication.write.database],
      });
      const schemaNames = await this.queryInterface.listSchemas();
      await this.queryInterface.createSchema('newSchema');
      const newSchemaNames = await this.queryInterface.listSchemas();

      expect(newSchemaNames).to.have.length(schemaNames.length + 1);
    });
  });

  describe('dropAllTables', () => {
    it('should drop all tables', async function () {
      await this.queryInterface.dropAllTables();
      const tableNames = await this.queryInterface.listTables();
      expect(tableNames).to.be.empty;

      await this.queryInterface.createTable('table', { name: DataTypes.STRING });
      const tableNames1 = await this.queryInterface.listTables();
      expect(tableNames1).to.have.length(1);

      await this.queryInterface.dropAllTables();
      const tableNames2 = await this.queryInterface.listTables();
      expect(tableNames2).to.be.empty;
    });

    it('should be able to skip given tables', async function () {
      await this.queryInterface.createTable('skipme', {
        name: DataTypes.STRING,
      });
      await this.queryInterface.dropAllTables({ skip: ['skipme'] });
      const result = await this.queryInterface.listTables();
      const tableNames = result.map((v: any) => v.tableName);

      expect(tableNames).to.contain('skipme');
    });

    it('should be able to drop a foreign key', async function () {
      await this.queryInterface.dropAllTables();

      const tableNames = await this.queryInterface.listTables();
      expect(tableNames).to.be.empty;

      await this.queryInterface.createTable('users', {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
      });
      await this.queryInterface.createTable('level', {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
      });
      await this.queryInterface.addColumn('users', 'level_id', {
        type: DataTypes.INTEGER,
        references: {
          table: 'level',
          key: 'id',
        },
        onUpdate: 'cascade',
        onDelete: 'set null',
      });

      const tableNames1 = await this.queryInterface.listTables();
      expect(tableNames1).to.have.length(2);

      await this.queryInterface.dropAllTables();

      const tableNames2 = await this.queryInterface.listTables();
      expect(tableNames2).to.be.empty;
    });
  });

  describe('indexes', () => {
    beforeEach(async function () {
      await this.queryInterface.dropTable('Group');
      await this.queryInterface.createTable('Group', {
        username: DataTypes.STRING,
        isAdmin: DataTypes.BOOLEAN,
        from: DataTypes.STRING,
      });
    });

    it('adds, reads and removes an index to the table', async function () {
      await this.queryInterface.addIndex('Group', ['username', 'isAdmin']);
      let indexes = await this.queryInterface.showIndex('Group');
      let indexColumns = uniq(indexes.map((index: any) => index.name));
      expect(indexColumns).to.include('group_username_is_admin');
      await this.queryInterface.removeIndex('Group', ['username', 'isAdmin']);
      indexes = await this.queryInterface.showIndex('Group');
      indexColumns = uniq(indexes.map((index: any) => index.name));
      expect(indexColumns).to.be.empty;
    });

    if (dialect.supports.schemas) {
      it('works with schemas', async function () {
        await this.sequelize.createSchema('schema');
        await this.queryInterface.createTable(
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
        await this.queryInterface.addIndex(
          { schema: 'schema', tableName: 'table' },
          ['name', 'isAdmin'],
          null,
          'schema_table',
        );
        const indexes = await this.queryInterface.showIndex({
          schema: 'schema',
          tableName: 'table',
        });
        expect(indexes.length).to.eq(1);
        expect(indexes[0].name).to.eq('table_name_is_admin');
      });
    }

    it('does not fail on reserved keywords', async function () {
      await this.queryInterface.addIndex('Group', ['from']);
    });
  });

  if (dialectName !== 'ibmi') {
    describe('renameColumn', () => {
      it('rename a simple column', async function () {
        const Users = this.sequelize.define(
          '_Users',
          {
            username: DataTypes.STRING,
          },
          { freezeTableName: true },
        );

        await Users.sync({ force: true });
        await this.queryInterface.renameColumn('_Users', 'username', 'pseudo');
        const table = await this.queryInterface.describeTable('_Users');
        expect(table).to.have.property('pseudo');
        expect(table).to.not.have.property('username');
      });

      if (dialect.supports.schemas) {
        it('works with schemas', async function () {
          await this.sequelize.createSchema('archive');
          const Users = this.sequelize.define(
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
          await this.queryInterface.renameColumn(
            {
              schema: 'archive',
              tableName: 'Users',
            },
            'username',
            'pseudo',
          );
          const table = await this.queryInterface.describeTable({
            schema: 'archive',
            tableName: 'Users',
          });
          expect(table).to.have.property('pseudo');
          expect(table).to.not.have.property('username');
        });
      }

      it('rename a column non-null without default value', async function () {
        const Users = this.sequelize.define(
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
        await this.queryInterface.renameColumn('_Users', 'username', 'pseudo');
        const table = await this.queryInterface.describeTable('_Users');
        expect(table).to.have.property('pseudo');
        expect(table).to.not.have.property('username');
      });

      it('rename a boolean column non-null without default value', async function () {
        const Users = this.sequelize.define(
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
        await this.queryInterface.renameColumn('_Users', 'active', 'enabled');
        const table = await this.queryInterface.describeTable('_Users');
        expect(table).to.have.property('enabled');
        expect(table).to.not.have.property('active');
      });

      if (dialectName !== 'db2') {
        // Db2 does not allow rename of a primary key column
        it('renames a column primary key autoIncrement column', async function () {
          const Fruits = this.sequelize.define(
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
          await this.queryInterface.renameColumn('Fruit', 'fruitId', 'fruit_id');
          const table = await this.queryInterface.describeTable('Fruit');
          expect(table).to.have.property('fruit_id');
          expect(table).to.not.have.property('fruitId');
        });
      }

      it('shows a reasonable error message when column is missing', async function () {
        const Users = this.sequelize.define(
          '_Users',
          {
            username: DataTypes.STRING,
          },
          { freezeTableName: true },
        );

        await Users.sync({ force: true });
        await expect(
          this.queryInterface.renameColumn('_Users', 'email', 'pseudo'),
        ).to.be.rejectedWith("Table _Users doesn't have the column email");
      });

      if (dialectName === 'sqlite3') {
        describe('with referencing rows', () => {
          async function createTables(
            sequelize: Sequelize,
            {
              action = 'CASCADE',
              defaultValue,
              named = false,
            }: {
              action?: string;
              defaultValue?: string;
              named?: boolean;
            } = {},
          ) {
            await sequelize.queryInterface.createTable('parents', {
              id: { type: DataTypes.INTEGER, primaryKey: true },
              label: DataTypes.TEXT,
              code: { type: DataTypes.TEXT, unique: !named, defaultValue },
            });
            if (named) {
              await sequelize.queryInterface.addConstraint('parents', {
                type: 'UNIQUE',
                name: 'unique_code',
                fields: ['code'],
              });
            }

            await populateTables(sequelize, action);
          }

          async function populateTables(sequelize: Sequelize, action = 'CASCADE') {
            await sequelize.queryRaw("INSERT INTO parents VALUES (1, 'one', 'A')");
            await sequelize.queryRaw(
              `CREATE TABLE children (id INTEGER PRIMARY KEY, pid INTEGER DEFAULT 0, CONSTRAINT child_parent FOREIGN KEY (pid) REFERENCES parents(id) ON DELETE ${action})`,
            );
            await sequelize.queryRaw('INSERT INTO children VALUES (7, 1)');
          }

          it('does not fall back to a destructive rebuild for unsafe renames', async function () {
            await createTables(this.sequelize);
            await expect(
              this.queryInterface.renameColumn('parents', 'id', 'new_id'),
            ).to.be.rejectedWith('Cannot safely rename');
            await expect(
              this.queryInterface.renameColumn('parents', 'label', '2024'),
            ).to.be.rejectedWith('Cannot safely rename');
            expect(
              await this.sequelize.queryRaw('SELECT * FROM parents', { type: QueryTypes.SELECT }),
            ).to.deep.equal([{ id: 1, label: 'one', code: 'A' }]);
            expect(
              await this.sequelize.queryRaw('SELECT * FROM children', { type: QueryTypes.SELECT }),
            ).to.deep.equal([{ id: 7, pid: 1 }]);
          });

          for (const [kind, named, defaultValue] of [
            ['inline', false],
            ['named', true],
            ['inline with a default', false, 'unknown'],
          ] as const) {
            it(`preserves a unique constraint (${kind}) on the renamed column`, async function () {
              if (semver.lt(this.sequelize.getDatabaseVersion(), '3.25.0')) {
                this.skip();
              }

              await createTables(this.sequelize, { named, defaultValue });
              await this.queryInterface.renameColumn('parents', 'code', 'sku');
              const constraints = await this.queryInterface.showConstraints('parents', {
                constraintName: named ? 'unique_code' : 'UNIQUE',
              });
              expect(constraints).to.have.length(1);
              expect(constraints[0].columnNames).to.deep.equal(['sku']);
              expect(
                await this.sequelize.queryRaw('SELECT * FROM parents', { type: QueryTypes.SELECT }),
              ).to.deep.equal([{ id: 1, label: 'one', sku: 'A' }]);
              expect(
                await this.sequelize.queryRaw('SELECT * FROM children', {
                  type: QueryTypes.SELECT,
                }),
              ).to.deep.equal([{ id: 7, pid: 1 }]);
              await expect(
                this.sequelize.queryRaw(
                  "INSERT INTO parents (id, label, sku) VALUES (2, 'two', 'A')",
                ),
              ).to.be.rejectedWith(UniqueConstraintError);
              if (defaultValue) {
                await this.sequelize.queryRaw(
                  "INSERT INTO parents (id, label) VALUES (3, 'three')",
                );
                expect(
                  await this.sequelize.queryRaw('SELECT sku FROM parents WHERE id = 3', {
                    type: QueryTypes.SELECT,
                  }),
                ).to.deep.equal([{ sku: defaultValue }]);
              }
            });
          }

          it('ignores quoted names in comments and collations in a UNIQUE list', async function () {
            await this.sequelize.queryRaw(
              'CREATE TABLE `parents` (`label` TEXT, CONSTRAINT `uq_label` UNIQUE (`label` COLLATE "NOCASE" /* was ("old_label") */))',
            );
            const [constraint] = await this.queryInterface.showConstraints('parents');
            expect(constraint.columnNames).to.deep.equal(['label']);
          });

          it('renames a unique column also mentioned in a comment', async function () {
            if (semver.lt(this.sequelize.getDatabaseVersion(), '3.25.0')) {
              this.skip();
            }

            await this.sequelize.queryRaw(
              'CREATE TABLE `parents` (`id` INTEGER PRIMARY KEY, `label` TEXT, `code` TEXT, CONSTRAINT `uq_code` UNIQUE (`code` /* was ("code") */))',
            );
            await populateTables(this.sequelize);
            await this.queryInterface.renameColumn('parents', 'code', 'sku');
            const [constraint] = await this.queryInterface.showConstraints('parents', {
              constraintName: 'uq_code',
            });
            expect(constraint.columnNames).to.deep.equal(['sku']);
            expect(
              await this.sequelize.queryRaw('SELECT * FROM parents', { type: QueryTypes.SELECT }),
            ).to.deep.equal([{ id: 1, label: 'one', sku: 'A' }]);
            expect(
              await this.sequelize.queryRaw('SELECT * FROM children', { type: QueryTypes.SELECT }),
            ).to.deep.equal([{ id: 7, pid: 1 }]);
            await expect(
              this.sequelize.queryRaw("INSERT INTO parents VALUES (2, 'two', 'A')"),
            ).to.be.rejectedWith(UniqueConstraintError);
          });

          it('restores the schema and data when a constraint disappears after native rename', async function () {
            if (semver.lt(this.sequelize.getDatabaseVersion(), '3.25.0')) {
              this.skip();
            }

            await this.sequelize.queryRaw(
              "CREATE TABLE `parents` (`id` INTEGER PRIMARY KEY, `label` TEXT UNIQUE, `code` TEXT CHECK (`code` <> 'bad'))",
            );
            await populateTables(this.sequelize);
            // Simulate lost metadata only after the real DDL has taken effect.
            const qi: AbstractQueryInterface = this.queryInterface;
            const read = qi.showConstraints.bind(qi);
            let observedRename = false;
            const stub = sinon.stub(qi, 'showConstraints').callsFake(async (...args) => {
              const constraints = await read(...args);
              const visible = constraints.filter(c => !c.columnNames?.includes('title'));
              observedRename ||= visible.length !== constraints.length;

              return visible;
            });
            try {
              await this.sequelize.transaction(async (transaction: Transaction) => {
                await this.sequelize.queryRaw("INSERT INTO parents VALUES (2, 'two', 'B')", {
                  transaction,
                });
                await expect(
                  qi.renameColumn('parents', 'label', 'title', { transaction }),
                ).to.be.rejectedWith('changes constraint metadata');
              });
            } finally {
              stub.restore();
            }

            expect(observedRename).to.equal(true);
            expect(
              await this.sequelize.queryRaw('SELECT * FROM parents ORDER BY id', {
                type: QueryTypes.SELECT,
              }),
            ).to.deep.equal([
              { id: 1, label: 'one', code: 'A' },
              { id: 2, label: 'two', code: 'B' },
            ]);
            expect(
              await this.sequelize.queryRaw('SELECT * FROM children', { type: QueryTypes.SELECT }),
            ).to.deep.equal([{ id: 7, pid: 1 }]);
            const error = await expect(this.sequelize.queryRaw("UPDATE parents SET code = 'bad'"))
              .to.be.rejected;
            expect(error.cause.message).to.include('CHECK constraint failed');
            await expect(
              this.sequelize.queryRaw("UPDATE parents SET label = 'one' WHERE id = 2"),
            ).to.be.rejectedWith(UniqueConstraintError);
          });

          it('keeps the existing rename behavior for an empty child table', async function () {
            await createTables(this.sequelize);
            await this.sequelize.queryRaw('DELETE FROM children');
            await this.queryInterface.renameColumn('parents', 'label', '2024');
            expect(
              await this.sequelize.queryRaw('SELECT * FROM parents', { type: QueryTypes.SELECT }),
            ).to.deep.equal([{ id: 1, 2024: 'one', code: 'A' }]);
          });

          it('reads database foreign key actions independently of result mappings', async function () {
            if (semver.lt(this.sequelize.getDatabaseVersion(), '3.25.0')) {
              this.skip();
            }

            await createTables(this.sequelize);
            const Options = this.sequelize.define('Options', {
              onDelete: { type: DataTypes.TEXT, columnName: 'on_delete' },
            });
            await this.queryInterface.addIndex('parents', ['label'], { unique: true });
            await this.queryInterface.renameColumn('parents', 'label', 'title', {
              model: Options,
              mapToModel: true,
            });
            expect(
              await this.sequelize.queryRaw('SELECT * FROM children', { type: QueryTypes.SELECT }),
            ).to.deep.equal([{ id: 7, pid: 1 }]);
            await expect(
              this.sequelize.queryRaw("INSERT INTO parents VALUES (2, 'one', 'B')"),
            ).to.be.rejectedWith(UniqueConstraintError);
          });

          for (const [action, inTransaction, expected] of [
            ['CASCADE', false, []],
            ['CASCADE', true, []],
            ['SET NULL', true, [{ id: 7, pid: null }]],
            ['SET DEFAULT', false, [{ id: 7, pid: 0 }]],
          ] as const) {
            it(`preserves ON DELETE ${action} rows when renaming an unrelated parent column ${inTransaction ? 'in a transaction' : 'without a transaction'}`, async function () {
              await createTables(this.sequelize, { action });
              await this.sequelize.queryRaw("INSERT INTO parents VALUES (0, 'default', 'D')");
              const rows = () =>
                this.sequelize.queryRaw('SELECT * FROM children', { type: QueryTypes.SELECT });
              const rename = (transaction?: Transaction) =>
                this.queryInterface.renameColumn('parents', 'label', 'title', { transaction });
              const operation = inTransaction ? this.sequelize.transaction(rename) : rename();
              if (semver.gte(this.sequelize.getDatabaseVersion(), '3.25.0')) {
                await operation;
                expect(
                  await this.sequelize.queryRaw('SELECT * FROM parents ORDER BY id', {
                    type: QueryTypes.SELECT,
                  }),
                ).to.deep.equal([
                  { id: 0, title: 'default', code: 'D' },
                  { id: 1, title: 'one', code: 'A' },
                ]);
              } else {
                await expect(operation).to.be.rejected;
                expect(
                  await this.sequelize.queryRaw('SELECT * FROM parents ORDER BY id', {
                    type: QueryTypes.SELECT,
                  }),
                ).to.deep.equal([
                  { id: 0, label: 'default', code: 'D' },
                  { id: 1, label: 'one', code: 'A' },
                ]);
              }

              expect(await rows()).to.deep.equal([{ id: 7, pid: 1 }]);
              await this.sequelize.queryRaw('DELETE FROM parents WHERE id = 1');
              expect(await rows()).to.deep.equal(expected);
            });
          }
        });
      }

      if (['postgres', 'sqlite3'].includes(dialectName)) {
        describe('with a partial unique index', () => {
          beforeEach(async function () {
            await this.queryInterface.createTable('items', {
              id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
              code: { type: DataTypes.STRING, allowNull: false },
              active: { type: DataTypes.INTEGER, allowNull: false },
              price: DataTypes.INTEGER,
            });
          });

          async function expectPartialUniqueIndex(
            queryInterface: AbstractQueryInterface,
            { active = 'active', code = 'code' },
          ) {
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
            it(`keeps the index when renaming the column "${columnName}"`, async function () {
              await this.queryInterface.addIndex('items', ['code'], {
                unique: true,
                where: { active: 1 },
              });

              await this.queryInterface.renameColumn('items', columnName, 'renamed');

              await expectPartialUniqueIndex(this.queryInterface, { [columnName]: 'renamed' });
            });
          }

          if (dialectName === 'sqlite3') {
            it('uses the transaction of the caller', async function () {
              await this.sequelize.transaction(
                { type: TransactionType.IMMEDIATE },
                async (transaction: Transaction) => {
                  await this.queryInterface.renameColumn('items', 'price', 'renamed', {
                    transaction,
                  });
                },
              );

              expect(await this.queryInterface.describeTable('items')).to.have.property('renamed');
            });

            it('uses the connection of the caller', async function () {
              await this.sequelize.withConnection(async (connection: any) => {
                await this.sequelize.queryRaw('BEGIN IMMEDIATE', { connection });
                await this.queryInterface.renameColumn('items', 'price', 'renamed', { connection });
                await this.sequelize.queryRaw('COMMIT', { connection });
              });

              expect(await this.queryInterface.describeTable('items')).to.have.property('renamed');
            });

            it('rolls back on the connection of the caller if an index cannot be recreated', async function () {
              await this.queryInterface.addIndex('items', ['code'], {
                unique: true,
                where: { active: 1 },
              });

              await this.sequelize.withConnection(async (connection: any) => {
                await this.sequelize.queryRaw('BEGIN', { connection });
                await expect(
                  this.queryInterface.renameColumn('items', 'price', 'code', { connection }),
                ).to.be.rejectedWith(DatabaseError, 'duplicate column name');
                await this.sequelize.queryRaw('COMMIT', { connection });
              });

              expect(await this.queryInterface.describeTable('items')).to.have.property('price');
              await expectPartialUniqueIndex(this.queryInterface, {});
            });

            it('only renames references to the column in the index', async function () {
              await this.sequelize.queryRaw(
                `CREATE UNIQUE INDEX active ON items (code COLLATE nocase) WHERE ACTIVE = 1 AND code <> 'active'`,
              );

              await this.queryInterface.renameColumn('items', 'active', 'nocase');

              const [index] = await this.queryInterface.showIndex('items');
              expect(index.name).to.equal('active');
              await expectPartialUniqueIndex(this.queryInterface, { active: 'nocase' });
              await this.queryInterface.bulkInsert('items', [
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
            if (
              dialectName === 'mariadb' &&
              semver.lt(this.sequelize.getDatabaseVersion(), '10.5.2')
            ) {
              this.skip();
            }
          });

          it('preserves generated columns when renaming them', async function () {
            await this.sequelize.queryRaw(
              'CREATE TABLE `generated_users` (' +
                '`first_name` VARCHAR(255), ' +
                '`last_name` VARCHAR(255), ' +
                "`full_name` VARCHAR(511) GENERATED ALWAYS AS (CONCAT(`first_name`, ' ', `last_name`)) STORED, " +
                '`initials` VARCHAR(2) GENERATED ALWAYS AS (CONCAT(LEFT(`first_name`, 1), LEFT(`last_name`, 1))) VIRTUAL' +
                ')',
            );

            try {
              await this.queryInterface.renameColumn(
                'generated_users',
                'full_name',
                'display_name',
              );
              await this.queryInterface.renameColumn('generated_users', 'initials', 'monogram');

              const columns = await this.sequelize.queryRaw(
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
              await this.queryInterface.dropTable('generated_users');
            }
          });

          it('renames a column with a CURRENT_TIMESTAMP default', async function () {
            await this.sequelize.queryRaw(
              'CREATE TABLE `_Users` (`username` VARCHAR(255), `registeredAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)',
            );
            await this.queryInterface.renameColumn('_Users', 'registeredAt', 'joinedAt');
            await this.queryInterface.insert(null, '_Users', { username: 'swen' });

            const [user] = await this.queryInterface.select(null, '_Users', {});
            expect(new Date(user.joinedAt).getFullYear()).to.be.greaterThan(2000);
          });
        });
      }
    });
  }

  describe('addColumn', () => {
    beforeEach(async function () {
      await this.queryInterface.createTable('users', {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
      });
    });

    it('should be able to add a foreign key reference', async function () {
      await this.queryInterface.createTable('level', {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
      });
      await this.queryInterface.addColumn('users', 'level_id', {
        type: DataTypes.INTEGER,
        references: {
          table: 'level',
          key: 'id',
        },
        onUpdate: 'cascade',
        onDelete: 'set null',
      });
      const table = await this.queryInterface.describeTable('users');
      expect(table).to.have.property('level_id');
    });

    it('addColumn expected error', async function () {
      await this.queryInterface.createTable('level2', {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
      });

      const testArgs = (...args: any[]) =>
        expect(this.queryInterface.addColumn(...args)).to.be.rejectedWith(
          Error,
          'addColumn takes at least 3 arguments (table, attribute name, attribute definition)',
        );

      await testArgs('users', 'level_id');
      await testArgs(null, 'level_id');
      await testArgs('users', null, {});
    });

    if (dialect.supports.schemas) {
      it('should work with schemas', async function () {
        await this.sequelize.createSchema('archive');
        await this.queryInterface.createTable(
          { tableName: 'users', schema: 'archive' },
          {
            id: {
              type: DataTypes.INTEGER,
              primaryKey: true,
              autoIncrement: true,
            },
          },
        );
        await this.queryInterface.addColumn({ tableName: 'users', schema: 'archive' }, 'level_id', {
          type: DataTypes.INTEGER,
        });
        const table = await this.queryInterface.describeTable({
          tableName: 'users',
          schema: 'archive',
        });
        expect(table).to.have.property('level_id');
      });
    }

    // TIMESTAMP is a synonym of ROWVERSION in SQL Server
    if (dialectName !== 'mssql') {
      it('allows inserting NULL in a nullable TIMESTAMP column', async function () {
        await this.queryInterface.addColumn('users', 'verifiedAt', {
          type: 'TIMESTAMP',
          allowNull: true,
        });
        await this.queryInterface.insert(null, 'users', { verifiedAt: null });

        const [user] = await this.queryInterface.select(null, 'users', {});
        expect(user.verifiedAt).to.equal(null);
      });
    }

    // Db2 does not support enums in alter column
    if (dialectName !== 'db2') {
      it('should work with enums (1)', async function () {
        await this.queryInterface.addColumn(
          'users',
          'someEnum',
          DataTypes.ENUM('value1', 'value2', 'value3'),
        );
      });

      it('should work with enums (2)', async function () {
        await this.queryInterface.addColumn('users', 'someOtherEnum', {
          type: DataTypes.ENUM(['value1', 'value2', 'value3']),
        });
      });
    }

    if (dialect.supports.dataTypes.ARRAY) {
      it('should be able to add a column of type of array of enums', async function () {
        await this.queryInterface.addColumn('users', 'tags', {
          allowNull: false,
          type: DataTypes.ARRAY(DataTypes.ENUM('Value1', 'Value2', 'Value3')),
        });
        const result = await this.queryInterface.describeTable('users');
        expect(result).to.have.property('tags');
        expect(result.tags.type).to.equal('ARRAY');
        expect(result.tags.allowNull).to.be.false;
      });
    }
  });
});
