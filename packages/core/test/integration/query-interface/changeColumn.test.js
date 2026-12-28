'use strict';

const chai = require('chai');

const expect = chai.expect;
const Support = require('../support');
const {
  AggregateError,
  DatabaseError,
  DataTypes,
  UniqueConstraintError,
} = require('@sequelize/core');
const isEqual = require('lodash/isEqual');

const dialect = Support.getTestDialect();

describe(Support.getTestDialectTeaser('QueryInterface'), () => {
  beforeEach(async function () {
    this.queryInterface = this.sequelize.queryInterface;
  });

  describe('changeColumn', () => {
    if (Support.sequelize.dialect.supports.schemas) {
      it('should support schemas', async function () {
        await this.sequelize.createSchema('archive');

        await this.queryInterface.createTable(
          {
            tableName: 'users',
            schema: 'archive',
          },
          {
            id: {
              type: DataTypes.INTEGER,
              primaryKey: true,
              autoIncrement: true,
            },
            currency: DataTypes.INTEGER,
          },
        );

        await this.queryInterface.changeColumn(
          {
            tableName: 'users',
            schema: 'archive',
          },
          'currency',
          {
            type: DataTypes.FLOAT,
          },
        );

        const table = await this.queryInterface.describeTable({
          tableName: 'users',
          schema: 'archive',
        });

        if (['postgres', 'postgres-native', 'mssql', 'db2'].includes(dialect)) {
          expect(table.currency.type).to.equal('REAL');
        } else if (dialect === 'oracle') {
          expect(table.currency.type).to.equal('BINARY_FLOAT');
        } else {
          expect(table.currency.type).to.equal('FLOAT');
        }
      });
    }

    it('should change columns', async function () {
      await this.queryInterface.createTable(
        {
          tableName: 'users',
        },
        {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          currency: DataTypes.INTEGER,
        },
      );
      if (dialect === 'db2') {
        // DB2 can change only one attr of a column
        await this.queryInterface.changeColumn('users', 'currency', {
          type: DataTypes.FLOAT,
        });
      } else {
        await this.queryInterface.changeColumn('users', 'currency', {
          type: DataTypes.FLOAT,
          allowNull: true,
        });
      }

      const table = await this.queryInterface.describeTable({
        tableName: 'users',
      });

      if (['postgres', 'postgres-native', 'mssql', 'sqlite3', 'db2'].includes(dialect)) {
        expect(table.currency.type).to.equal('REAL');
      } else if (dialect === 'oracle') {
        expect(table.currency.type).to.equal('BINARY_FLOAT');
      } else {
        expect(table.currency.type).to.equal('FLOAT');
      }
    });

    // MSSQL doesn't support using a modified column in a check constraint.
    // https://docs.microsoft.com/en-us/sql/t-sql/statements/alter-table-transact-sql
    if (dialect !== 'mssql' && dialect !== 'db2') {
      it('should work with enums (case 1)', async function () {
        await this.queryInterface.createTable(
          {
            tableName: 'users',
          },
          {
            firstName: DataTypes.STRING,
          },
        );

        await this.queryInterface.changeColumn('users', 'firstName', {
          type: DataTypes.ENUM(['value1', 'value2', 'value3']),
        });
      });

      it('should work with enums (case 2)', async function () {
        await this.queryInterface.createTable(
          {
            tableName: 'users',
          },
          {
            firstName: DataTypes.STRING,
          },
        );

        await this.queryInterface.changeColumn('users', 'firstName', {
          type: DataTypes.ENUM(['value1', 'value2', 'value3']),
        });
      });

      if (Support.sequelize.dialect.supports.dataTypes.ARRAY) {
        it('should work with arrays of enums', async function () {
          await this.queryInterface.createTable('users', {
            id: {
              type: DataTypes.INTEGER,
              primaryKey: true,
              autoIncrement: true,
            },
            tags: DataTypes.ARRAY(DataTypes.STRING),
          });

          await this.queryInterface.changeColumn('users', 'tags', {
            type: DataTypes.ARRAY(DataTypes.ENUM(['x', 'y'])),
          });

          const table = await this.queryInterface.describeTable('users');

          expect(table.tags.type).to.equal('ARRAY');

          const insert = values =>
            this.sequelize.query(
              `INSERT INTO "users" ("tags") VALUES (ARRAY[${values}]::"enum_users_tags"[])`,
            );

          await insert(`'x', 'y'`);

          await expect(insert(`'nope'`)).to.be.rejected;
        });
      }

      it('should work with enums that are unique', async function () {
        await this.queryInterface.createTable('users', {
          status: DataTypes.STRING,
        });

        await this.queryInterface.changeColumn('users', 'status', {
          type: DataTypes.ENUM(['pending', 'complete']),
          unique: true,
        });
      });

      it('should work with enums with a default value', async function () {
        await this.queryInterface.createTable('users', {
          status: DataTypes.STRING,
        });

        await this.queryInterface.changeColumn('users', 'status', {
          type: DataTypes.ENUM(['pending', 'complete']),
          defaultValue: 'pending',
        });
      });

      if (Support.sequelize.dialect.supports.schemas) {
        it('should work with enums with schemas', async function () {
          await this.sequelize.createSchema('archive');

          await this.queryInterface.createTable(
            {
              tableName: 'users',
              schema: 'archive',
            },
            {
              firstName: DataTypes.STRING,
            },
          );

          await this.queryInterface.changeColumn(
            {
              tableName: 'users',
              schema: 'archive',
            },
            'firstName',
            {
              type: DataTypes.ENUM(['value1', 'value2', 'value3']),
            },
          );
        });
      }

      if (dialect === 'postgres') {
        it('should preserve enum array casts and comments together', async function () {
          await this.queryInterface.createTable('users', {
            tags: DataTypes.ARRAY(DataTypes.STRING),
          });
          await this.sequelize.query(`INSERT INTO "users" ("tags") VALUES (ARRAY['pending'])`);

          await this.queryInterface.changeColumn('users', 'tags', {
            type: DataTypes.ARRAY(DataTypes.ENUM(['pending', 'complete'])),
            comment: 'REFERENCES old tags (v2)',
          });

          const table = await this.queryInterface.describeTable('users');
          const [rows] = await this.sequelize.query('SELECT "tags"[1] AS "tag" FROM "users"');

          expect(table.tags.type).to.equal('ARRAY');
          expect(table.tags.comment).to.equal('REFERENCES old tags (v2)');
          expect(rows).to.deep.equal([{ tag: 'pending' }]);
          await expect(
            this.sequelize.query(
              `INSERT INTO "users" ("tags") VALUES (ARRAY['invalid']::"enum_users_tags"[])`,
            ),
          ).to.be.rejected;
        });

        it('should restore enum defaults before applying comments', async function () {
          await this.queryInterface.createTable('users', {
            status: { type: DataTypes.STRING, defaultValue: 'pending' },
          });

          await this.queryInterface.changeColumn('users', 'status', {
            type: DataTypes.ENUM(['pending', 'complete']),
            defaultValue: 'complete',
            comment: 'DEFAULT status (v2)',
          });
          await this.sequelize.query('INSERT INTO "users" DEFAULT VALUES');

          const table = await this.queryInterface.describeTable('users');
          const [rows] = await this.sequelize.query('SELECT "status" FROM "users"');

          expect(table.status.comment).to.equal('DEFAULT status (v2)');
          expect(rows).to.deep.equal([{ status: 'complete' }]);
        });

        it('should work with enums with comments containing parentheses', async function () {
          await this.queryInterface.createTable('users', {
            status: DataTypes.STRING,
          });

          await this.queryInterface.changeColumn('users', 'status', {
            type: DataTypes.ENUM(['pending', 'complete']),
            allowNull: false,
            comment: 'Amount (in cents)',
          });

          const table = await this.queryInterface.describeTable('users');

          expect(table.status.type).to.equal('USER-DEFINED');
          expect(table.status.special).to.deep.equal(['pending', 'complete']);
          expect(table.status.allowNull).to.be.false;
          expect(table.status.comment).to.equal('Amount (in cents)');
        });

        const keywordComments = [
          { keyword: 'NOT NULL', type: DataTypes.STRING, comment: 'do NOT NULL this' },
          { keyword: 'PRIMARY KEY', type: DataTypes.STRING, comment: 'was PRIMARY KEY once' },
          { keyword: 'DEFAULT', type: DataTypes.STRING, comment: 'the DEFAULT value' },
          { keyword: 'REFERENCES', type: DataTypes.STRING, comment: 'REFERENCES other table' },
          { keyword: 'UNIQUE', type: DataTypes.STRING, comment: 'must be UNIQUE' },
          { keyword: 'SERIAL', type: DataTypes.INTEGER, comment: 'legacy SERIAL id' },
        ];

        for (const { comment, keyword, type } of keywordComments) {
          it(`should not let a comment containing ${keyword} change the column definition`, async function () {
            await this.queryInterface.createTable('users', { value: type });

            await this.queryInterface.changeColumn('users', 'value', { type, comment });

            const table = await this.queryInterface.describeTable('users');

            expect(table.value.comment).to.equal(comment);
            expect(table.value.allowNull).to.be.true;
          });
        }

        it('should keep a comment containing REFERENCES intact on an enum column', async function () {
          await this.queryInterface.createTable('users', { status: DataTypes.STRING });

          await this.queryInterface.changeColumn('users', 'status', {
            type: DataTypes.ENUM(['pending', 'complete']),
            comment: 'REFERENCES the old (legacy) table',
          });

          const table = await this.queryInterface.describeTable('users');

          expect(table.status.special).to.deep.equal(['pending', 'complete']);
          expect(table.status.comment).to.equal('REFERENCES the old (legacy) table');
        });
      }
    }

    describe('unique', () => {
      beforeEach(async function () {
        await this.queryInterface.createTable('users', {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          email: DataTypes.STRING,
          firstName: DataTypes.STRING,
          lastName: DataTypes.STRING,
        });
      });

      it('adds a unique key to the column', async function () {
        await this.queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
          unique: true,
        });

        expect(await getUniqueIndexes(this.queryInterface, 'users', 'email')).to.have.length(1);

        await this.queryInterface.bulkInsert('users', [{ email: 'a@example.com' }]);
        await expect(
          this.queryInterface.bulkInsert('users', [{ email: 'a@example.com' }]),
        ).to.be.rejectedWith(UniqueConstraintError);
      });

      // https://github.com/sequelize/sequelize/issues/9057
      it('adds a unique key to the column while making it NOT NULL', async function () {
        await this.queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
          allowNull: false,
          unique: true,
        });

        const table = await this.queryInterface.describeTable('users');
        expect(table.email.allowNull).to.equal(false);
        expect(await getUniqueIndexes(this.queryInterface, 'users', 'email')).to.have.length(1);

        await this.queryInterface.bulkInsert('users', [{ email: 'a@example.com' }]);
        await expect(
          this.queryInterface.bulkInsert('users', [{ email: 'a@example.com' }]),
        ).to.be.rejectedWith(UniqueConstraintError);
      });

      // Db2 can leave the table "reorg pending" after making a column nullable
      it('adds a unique key to the column while making it nullable', async function () {
        await this.queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
          allowNull: false,
        });

        await this.queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
          allowNull: true,
          unique: true,
        });

        const table = await this.queryInterface.describeTable('users');
        expect(table.email.allowNull).to.equal(true);
        expect(await getUniqueIndexes(this.queryInterface, 'users', 'email')).to.have.length(1);
      });

      if (dialect === 'db2') {
        // REORG TABLE commits the current transaction
        it('does not reorganize the table inside of a transaction', async function () {
          const transaction = await this.sequelize.startUnmanagedTransaction();
          try {
            await this.queryInterface.bulkInsert('users', [{ email: 'a@example.com' }], {
              transaction,
            });

            await expect(
              this.queryInterface.changeColumn(
                'users',
                'email',
                { type: DataTypes.STRING, allowNull: false, unique: true },
                { transaction },
              ),
            ).to.be.rejectedWith('needs to be reorganized (REORG TABLE)');
          } finally {
            await transaction.rollback();
          }

          const [rows] = await this.sequelize.query('SELECT COUNT(*) AS "count" FROM "users"');
          expect(Number(rows[0].count)).to.equal(0);
        });
      }

      if (['mysql', 'mssql', 'db2', 'ibmi', 'oracle'].includes(dialect)) {
        it('throws a clear error before changing the column if its type cannot be unique', async function () {
          const tableBefore = await this.queryInterface.describeTable('users');

          await expect(
            this.queryInterface.changeColumn('users', 'email', {
              type: DataTypes.TEXT,
              unique: true,
            }),
          ).to.be.rejectedWith(
            Error,
            `Column "email" cannot be unique: ${dialect} does not support unique constraints on`,
          );

          const tableAfter = await this.queryInterface.describeTable('users');
          expect(tableAfter.email.type).to.equal(tableBefore.email.type);
        });
      }

      // https://github.com/sequelize/sequelize/issues/17978
      it('does not add a second unique key if the column is already unique', async function () {
        const attribute = { type: DataTypes.STRING, unique: true };
        await this.queryInterface.changeColumn('users', 'email', attribute);
        await this.queryInterface.changeColumn('users', 'email', attribute);
        await this.queryInterface.changeColumn('users', 'email', attribute);

        expect(await getUniqueIndexes(this.queryInterface, 'users', 'email')).to.have.length(1);
        expect(
          await getUniqueConstraints(this.queryInterface, 'users', 'email'),
        ).to.have.length.at.most(1);
      });

      it('does not add a unique key if the column already has a unique index', async function () {
        await this.queryInterface.addIndex('users', {
          fields: ['email'],
          unique: true,
          name: 'users_email_unique_index',
        });

        await this.queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
          unique: true,
        });

        const indexes = await getUniqueIndexes(this.queryInterface, 'users', 'email');
        expect(indexes.map(index => index.name)).to.deep.equal(['users_email_unique_index']);
      });

      it('does not add a unique key if the column was created unique', async function () {
        await this.queryInterface.dropTable('users');
        await this.queryInterface.createTable('users', {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          // Db2 does not accept unique constraints on nullable columns
          email: { type: DataTypes.STRING, allowNull: false, unique: true },
        });

        expect(await getUniqueIndexes(this.queryInterface, 'users', 'email')).to.have.length(1);

        await this.queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
          allowNull: false,
          unique: true,
        });

        expect(await getUniqueIndexes(this.queryInterface, 'users', 'email')).to.have.length(1);
      });

      it('rejects named and composite unique keys', async function () {
        for (const unique of ['users_full_name_unique', { name: 'users_full_name_unique' }]) {
          await expect(
            this.queryInterface.changeColumn('users', 'firstName', {
              type: DataTypes.STRING,
              unique,
            }),
          ).to.be.rejectedWith(
            TypeError,
            'queryInterface.changeColumn only accepts "unique: true"',
          );
        }

        expect(await getUniqueIndexes(this.queryInterface, 'users', 'firstName')).to.have.length(0);
      });

      if (['postgres', 'mysql', 'mariadb', 'sqlite3', 'mssql', 'oracle'].includes(dialect)) {
        it('does not change the column if the unique key cannot be added', async function () {
          await this.queryInterface.bulkInsert('users', [
            { email: 'a@example.com' },
            { email: 'a@example.com' },
          ]);

          const promise = this.queryInterface.changeColumn('users', 'email', {
            type: DataTypes.STRING,
            allowNull: false,
            unique: true,
          });
          if (dialect === 'oracle') {
            await expect(promise).to.be.rejectedWith(DatabaseError, /^ORA-02299:/);
          } else if (dialect === 'mssql') {
            const error = await expect(promise).to.be.rejectedWith(AggregateError);
            expect(error.errors[0].message).to.match(/duplicate key was found/);
          } else {
            await expect(promise).to.be.rejectedWith(UniqueConstraintError);
          }

          const table = await this.queryInterface.describeTable('users');
          expect(table.email.allowNull).to.equal(true);
          expect(await getUniqueIndexes(this.queryInterface, 'users', 'email')).to.have.length(0);
        });
      }

      if (dialect === 'postgres') {
        it('does not count partial unique indexes and unique indexes with expressions', async function () {
          await this.sequelize.query(
            'CREATE UNIQUE INDEX "users_email_partial" ON "users" ("email") WHERE "firstName" IS NULL',
          );
          await this.sequelize.query(
            'CREATE UNIQUE INDEX "users_email_lower_name" ON "users" ("email", lower("lastName"))',
          );

          await this.queryInterface.changeColumn('users', 'email', {
            type: DataTypes.STRING,
            unique: true,
          });

          await this.queryInterface.bulkInsert('users', [
            { email: 'a@example.com', firstName: 'a', lastName: 'a' },
          ]);
          await expect(
            this.queryInterface.bulkInsert('users', [
              { email: 'a@example.com', firstName: 'b', lastName: 'b' },
            ]),
          ).to.be.rejectedWith(UniqueConstraintError);
        });
      }

      if (['postgres', 'sqlite3'].includes(dialect)) {
        it('adds a unique key if the column only has a partial unique index', async function () {
          await this.queryInterface.addIndex('users', ['email'], {
            unique: true,
            where: { firstName: 'a' },
          });

          await this.queryInterface.changeColumn('users', 'email', {
            type: DataTypes.STRING,
            unique: true,
          });

          await this.queryInterface.bulkInsert('users', [
            { email: 'a@example.com', firstName: 'b' },
          ]);
          await expect(
            this.queryInterface.bulkInsert('users', [{ email: 'a@example.com', firstName: 'c' }]),
          ).to.be.rejectedWith(UniqueConstraintError);
        });
      }

      it('does not remove the unique key when unique is not set', async function () {
        await this.queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
          unique: true,
        });

        await this.queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
        });

        expect(await getUniqueIndexes(this.queryInterface, 'users', 'email')).to.have.length(1);
      });
    });

    describe('should support foreign keys', () => {
      beforeEach(async function () {
        await this.queryInterface.createTable('users', {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          level_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
          },
        });

        await this.queryInterface.createTable('level', {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
        });
      });

      it('able to change column to foreign key', async function () {
        const foreignKeys = await this.queryInterface.showConstraints('users', {
          constraintType: 'FOREIGN KEY',
        });
        expect(foreignKeys).to.be.an('array');
        expect(foreignKeys).to.be.empty;

        await this.queryInterface.changeColumn('users', 'level_id', {
          type: DataTypes.INTEGER,
          references: {
            table: 'level',
            key: 'id',
          },
          onUpdate: 'cascade',
          onDelete: 'cascade',
        });

        const newForeignKeys = await this.queryInterface.showConstraints('users', {
          constraintType: 'FOREIGN KEY',
        });
        expect(newForeignKeys).to.be.an('array');
        expect(newForeignKeys).to.have.lengthOf(1);
        expect(newForeignKeys[0].columnNames).to.deep.equal(['level_id']);
      });

      it('able to change column property without affecting other properties', async function () {
        // 1. look for users table information
        // 2. change column level_id on users to have a Foreign Key
        // 3. look for users table Foreign Keys information
        // 4. change column level_id AGAIN to allow null values
        // 5. look for new foreign keys information
        // 6. look for new table structure information
        // 7. compare foreign keys and tables(before and after the changes)
        const firstTable = await this.queryInterface.describeTable({
          tableName: 'users',
        });

        await this.queryInterface.changeColumn('users', 'level_id', {
          type: DataTypes.INTEGER,
          references: {
            table: 'level',
            key: 'id',
          },
          onUpdate: 'cascade',
          onDelete: 'cascade',
        });

        const keys = await this.queryInterface.showConstraints('users', {
          constraintType: 'FOREIGN KEY',
        });
        const firstForeignKeys = keys;

        await this.queryInterface.changeColumn('users', 'level_id', {
          type: DataTypes.INTEGER,
          allowNull: true,
        });

        const newForeignKeys = await this.queryInterface.showConstraints('users', {
          constraintType: 'FOREIGN KEY',
        });
        expect(firstForeignKeys.length).to.equal(newForeignKeys.length);
        expect(firstForeignKeys[0].columnNames).to.deep.equal(['level_id']);
        expect(firstForeignKeys[0].columnNames).to.deep.equal(newForeignKeys[0].columnNames);

        const describedTable = await this.queryInterface.describeTable({
          tableName: 'users',
        });

        expect(describedTable.level_id).to.have.property('allowNull');
        expect(describedTable.level_id.allowNull).to.not.equal(firstTable.level_id.allowNull);
        expect(describedTable.level_id.allowNull).to.equal(true);
      });

      if (!['db2', 'ibmi', 'sqlite3', 'oracle'].includes(dialect)) {
        it('should change the comment of column', async function () {
          const describedTable = await this.queryInterface.describeTable({
            tableName: 'users',
          });

          expect(describedTable.level_id.comment).to.equal(null);

          await this.queryInterface.changeColumn('users', 'level_id', {
            type: DataTypes.INTEGER,
            comment: 'FooBar',
          });

          const describedTable2 = await this.queryInterface.describeTable({ tableName: 'users' });
          expect(describedTable2.level_id.comment).to.equal('FooBar');
        });
      }
    });

    // sqlite has limited ALTER TABLE capapibilites which requires a workaround involving recreating tables.
    // This leads to issues with losing data or losing foreign key references.
    // The tests below address these problems
    // TODO: run in all dialects
    if (dialect === 'sqlite3') {
      it('should not loose indexes & unique constraints when adding or modifying columns', async function () {
        await this.queryInterface.createTable('foos', {
          id: {
            allowNull: false,
            autoIncrement: true,
            primaryKey: true,
            type: DataTypes.INTEGER,
          },
          name: {
            allowNull: false,
            unique: true,
            type: DataTypes.STRING,
          },
          email: {
            allowNull: false,
            unique: true,
            type: DataTypes.STRING,
          },
          birthday: {
            allowNull: false,
            type: DataTypes.DATEONLY,
          },
        });

        await this.queryInterface.addIndex('foos', ['birthday']);
        const initialIndexes = await this.queryInterface.showIndex('foos');
        let table = await this.queryInterface.describeTable('foos');
        expect(table.email.unique).to.equal(true, '(0) email column should be unique');
        expect(table.name.unique).to.equal(true, '(0) name column should be unique');

        await this.queryInterface.addColumn('foos', 'phone', {
          type: DataTypes.STRING,
          defaultValue: null,
          allowNull: true,
        });

        expect(await this.queryInterface.showIndex('foos')).to.deep.equal(
          initialIndexes,
          'addColumn should not modify indexes',
        );

        table = await this.queryInterface.describeTable('foos');
        expect(table.phone.allowNull).to.equal(true, '(1) phone column should allow null values');
        expect(table.phone.defaultValue).to.equal(
          null,
          '(1) phone column should have a default value of null',
        );
        expect(table.email.unique).to.equal(true, '(1) email column should remain unique');
        expect(table.name.unique).to.equal(true, '(1) name column should remain unique');

        await this.queryInterface.changeColumn('foos', 'email', {
          type: DataTypes.STRING,
          allowNull: true,
        });

        expect(await this.queryInterface.showIndex('foos')).to.deep.equal(
          initialIndexes,
          'changeColumn should not modify indexes',
        );

        table = await this.queryInterface.describeTable('foos');
        expect(table.email.allowNull).to.equal(true, '(2) email column should allow null values');
        expect(table.email.unique).to.equal(true, '(2) email column should remain unique');
        expect(table.name.unique).to.equal(true, '(2) name column should remain unique');
      });

      it('should keep partial unique indexes partial when changing or removing other columns', async function () {
        await this.queryInterface.createTable('items', {
          id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
          code: { type: DataTypes.STRING, allowNull: false },
          active: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
          price: { type: DataTypes.INTEGER },
        });
        await this.queryInterface.addIndex('items', ['code'], {
          unique: true,
          where: { active: 1 },
        });

        await this.queryInterface.changeColumn('items', 'price', {
          type: DataTypes.INTEGER,
          allowNull: false,
          defaultValue: 10,
        });
        await this.queryInterface.removeColumn('items', 'price');

        const table = await this.queryInterface.describeTable('items');
        expect(table.code.unique).to.equal(false);
        await this.queryInterface.bulkInsert('items', [
          { code: 'a', active: 0 },
          { code: 'a', active: 0 },
          { code: 'a', active: 1 },
        ]);
        await expect(
          this.queryInterface.bulkInsert('items', [{ code: 'a', active: 1 }]),
        ).to.be.rejectedWith(UniqueConstraintError);
      });

      it('should add unique constraints to 2 columns and keep allowNull', async function () {
        await this.queryInterface.createTable(
          {
            tableName: 'Foos',
          },
          {
            id: {
              allowNull: false,
              autoIncrement: true,
              primaryKey: true,
              type: DataTypes.INTEGER,
            },
            name: {
              allowNull: false,
              type: DataTypes.STRING,
            },
            email: {
              allowNull: true,
              type: DataTypes.STRING,
            },
          },
        );

        await this.queryInterface.changeColumn('Foos', 'name', {
          type: DataTypes.STRING,
          unique: true,
        });
        await this.queryInterface.changeColumn('Foos', 'email', {
          type: DataTypes.STRING,
          unique: true,
        });

        const table = await this.queryInterface.describeTable({
          tableName: 'Foos',
        });
        expect(table.name.allowNull).to.equal(false);
        expect(table.name.unique).to.equal(true);
        expect(table.email.allowNull).to.equal(true);
        expect(table.email.unique).to.equal(true);
      });

      it('should not remove foreign keys when adding or modifying columns', async function () {
        const Task = this.sequelize.define('Task', { title: DataTypes.STRING });
        const User = this.sequelize.define('User', { username: DataTypes.STRING });

        User.hasOne(Task);

        await User.sync({ force: true });
        await Task.sync({ force: true });

        await this.queryInterface.addColumn('Tasks', 'bar', DataTypes.INTEGER);
        let refs = await this.queryInterface.showConstraints(Task, {
          constraintType: 'FOREIGN KEY',
        });
        expect(refs.length).to.equal(1, 'should keep foreign key after adding column');
        expect(refs[0].columnNames).to.deep.equal(['userId']);
        expect(refs[0].referencedTableName).to.equal('Users');
        expect(refs[0].referencedColumnNames).to.deep.equal(['id']);

        await this.queryInterface.changeColumn('Tasks', 'bar', DataTypes.STRING);
        refs = await this.queryInterface.showConstraints(Task, { constraintType: 'FOREIGN KEY' });
        expect(refs.length).to.equal(1, 'should keep foreign key after changing column');
        expect(refs[0].columnNames).to.deep.equal(['userId']);
        expect(refs[0].referencedTableName).to.equal('Users');
        expect(refs[0].referencedColumnNames).to.deep.equal(['id']);

        await this.queryInterface.renameColumn('Tasks', 'bar', 'foo');
        refs = await this.queryInterface.showConstraints(Task, { constraintType: 'FOREIGN KEY' });
        expect(refs.length).to.equal(1, 'should keep foreign key after renaming column');
        expect(refs[0].columnNames).to.deep.equal(['userId']);
        expect(refs[0].referencedTableName).to.equal('Users');
        expect(refs[0].referencedColumnNames).to.deep.equal(['id']);
      });

      it('should retain ON UPDATE and ON DELETE constraints after a column is changed', async function () {
        await this.queryInterface.createTable('level', {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          name: {
            type: DataTypes.STRING,
            allowNull: false,
          },
        });

        await this.queryInterface.createTable('users', {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          name: {
            type: DataTypes.STRING,
            allowNull: true,
          },
          level_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
              key: 'id',
              table: 'level',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
          },
        });

        await this.queryInterface.changeColumn('users', 'name', {
          type: DataTypes.STRING,
          allowNull: false,
        });

        await this.queryInterface.changeColumn('users', 'level_id', {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: {
            key: 'id',
            table: 'level',
          },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        });

        const constraints = await this.queryInterface.showConstraints('users');
        const foreignKey = constraints.find(
          constraint => constraint.constraintType === 'FOREIGN KEY',
        );
        expect(foreignKey).to.not.be.undefined;
        expect(foreignKey).to.have.property('deleteAction', 'CASCADE');
        expect(foreignKey).to.have.property('updateAction', 'CASCADE');
      });

      it('should change columns with foreign key constraints without data loss', async function () {
        await this.queryInterface.createTable('users', {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          name: {
            type: DataTypes.INTEGER,
            allowNull: true,
          },
          level_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
              key: 'id',
              table: 'level',
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
          },
        });

        await this.queryInterface.createTable('level', {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          name: {
            type: DataTypes.STRING,
            allowNull: false,
          },
        });

        const levels = [
          {
            id: 1,
            name: 'L1',
          },
          {
            id: 2,
            name: 'L2',
          },
          {
            id: 3,
            name: 'L3',
          },
        ];

        const users = [
          {
            name: 'Morpheus',
            level_id: 2,
          },
          {
            name: 'Neo',
            level_id: 1,
          },
        ];

        await this.queryInterface.bulkInsert('level', levels);
        await this.queryInterface.bulkInsert('users', users);

        await this.queryInterface.changeColumn('level', 'name', {
          type: DataTypes.STRING,
          allowNull: true,
        });

        const userRows = await this.queryInterface.sequelize.query('SELECT * from users;', {
          type: 'SELECT',
        });

        expect(userRows).to.have.length(users.length, 'user records should be unaffected');
      });
    }
  });
});

/**
 * Returns the unique indexes that cover exactly the given column (excluding the primary key).
 * Unique constraints are backed by a unique index in all dialects tested here,
 * so this also counts unique constraints.
 *
 * @param {object} queryInterface
 * @param {string} tableName
 * @param {string} columnName
 */
async function getUniqueIndexes(queryInterface, tableName, columnName) {
  const indexes = await queryInterface.showIndex(tableName);

  return indexes.filter(
    index =>
      index.unique &&
      !index.primary &&
      isEqual(
        index.fields.map(field => field.attribute),
        [columnName],
      ),
  );
}

/**
 * Returns the unique constraints that cover exactly the given column.
 *
 * @param {object} queryInterface
 * @param {string} tableName
 * @param {string} columnName
 */
async function getUniqueConstraints(queryInterface, tableName, columnName) {
  const constraints = await queryInterface.showConstraints(tableName, {
    constraintType: 'UNIQUE',
  });

  return constraints.filter(constraint => isEqual(constraint.columnNames, [columnName]));
}
