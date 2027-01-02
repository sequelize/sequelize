/* eslint-disable no-await-in-loop */
import {
  AggregateError,
  DatabaseError,
  DataTypes,
  QueryTypes,
  UniqueConstraintError,
} from '@sequelize/core';
import { expect } from 'chai';
import isEqual from 'lodash/isEqual.js';
import { expectPerDialect, getTestDialect, sequelize } from '../support.js';

const { queryInterface } = sequelize;
const dialect = getTestDialect();

describe('QueryInterface#changeColumn', () => {
  if (sequelize.dialect.supports.schemas) {
    it('should support schemas', async () => {
      await sequelize.createSchema('archive');

      await queryInterface.createTable(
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

      await queryInterface.changeColumn(
        {
          tableName: 'users',
          schema: 'archive',
        },
        'currency',
        {
          type: DataTypes.FLOAT,
        },
      );

      const table = await queryInterface.describeTable({
        tableName: 'users',
        schema: 'archive',
      });

      expectPerDialect(() => table.currency.type, {
        default: 'FLOAT',
        'db2 mssql postgres sqlite3': 'REAL',
        oracle: 'BINARY_FLOAT',
      });
    });
  }

  it('should change columns', async () => {
    await queryInterface.createTable(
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
      await queryInterface.changeColumn('users', 'currency', {
        type: DataTypes.FLOAT,
      });
    } else {
      await queryInterface.changeColumn('users', 'currency', {
        type: DataTypes.FLOAT,
        allowNull: true,
      });
    }

    const table = await queryInterface.describeTable({
      tableName: 'users',
    });

    expectPerDialect(() => table.currency.type, {
      default: 'FLOAT',
      'db2 mssql postgres sqlite3': 'REAL',
      oracle: 'BINARY_FLOAT',
    });
  });

  // MSSQL doesn't support using a modified column in a check constraint.
  // https://docs.microsoft.com/en-us/sql/t-sql/statements/alter-table-transact-sql
  if (dialect !== 'mssql' && dialect !== 'db2') {
    it('should work with enums', async () => {
      await queryInterface.createTable(
        {
          tableName: 'users',
        },
        {
          firstName: DataTypes.STRING,
        },
      );

      await queryInterface.changeColumn('users', 'firstName', {
        type: DataTypes.ENUM(['value1', 'value2', 'value3']),
      });
    });

    if (sequelize.dialect.supports.dataTypes.ARRAY) {
      it('should work with arrays of enums', async () => {
        await queryInterface.createTable('users', {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          tags: DataTypes.ARRAY(DataTypes.STRING),
        });

        await queryInterface.changeColumn('users', 'tags', {
          type: DataTypes.ARRAY(DataTypes.ENUM(['x', 'y'])),
        });

        const table = await queryInterface.describeTable('users');

        expect(table.tags.type).to.equal('ARRAY');

        const insert = async (values: string) =>
          sequelize.query(
            `INSERT INTO "users" ("tags") VALUES (ARRAY[${values}]::"enum_users_tags"[])`,
          );

        await insert(`'x', 'y'`);

        await expect(insert(`'nope'`)).to.be.rejected;
      });
    }

    it('should work with enums that are unique', async () => {
      await queryInterface.createTable('users', {
        status: DataTypes.STRING,
      });

      await queryInterface.changeColumn('users', 'status', {
        type: DataTypes.ENUM(['pending', 'complete']),
        unique: true,
      });
    });

    it('should work with enums with a default value', async () => {
      await queryInterface.createTable('users', {
        status: DataTypes.STRING,
      });

      await queryInterface.changeColumn('users', 'status', {
        type: DataTypes.ENUM(['pending', 'complete']),
        defaultValue: 'pending',
      });
    });

    if (sequelize.dialect.supports.schemas) {
      it('should work with enums with schemas', async () => {
        await sequelize.createSchema('archive');

        await queryInterface.createTable(
          {
            tableName: 'users',
            schema: 'archive',
          },
          {
            firstName: DataTypes.STRING,
          },
        );

        await queryInterface.changeColumn(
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
  }

  describe('unique', () => {
    beforeEach(async () => {
      await queryInterface.createTable('users', {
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

    it('adds a unique key to the column', async () => {
      await queryInterface.changeColumn('users', 'email', {
        type: DataTypes.STRING,
        unique: true,
      });

      expect(await getUniqueIndexes('users', 'email')).to.have.length(1);

      await queryInterface.bulkInsert('users', [{ email: 'a@example.com' }]);
      await expect(
        queryInterface.bulkInsert('users', [{ email: 'a@example.com' }]),
      ).to.be.rejectedWith(UniqueConstraintError);
    });

    // https://github.com/sequelize/sequelize/issues/9057
    it('adds a unique key to the column while making it NOT NULL', async () => {
      await queryInterface.changeColumn('users', 'email', {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      });

      const table = await queryInterface.describeTable('users');
      expect(table.email.allowNull).to.equal(false);
      expect(await getUniqueIndexes('users', 'email')).to.have.length(1);

      await queryInterface.bulkInsert('users', [{ email: 'a@example.com' }]);
      await expect(
        queryInterface.bulkInsert('users', [{ email: 'a@example.com' }]),
      ).to.be.rejectedWith(UniqueConstraintError);
    });

    // Db2 can leave the table "reorg pending" after making a column nullable
    it('adds a unique key to the column while making it nullable', async () => {
      await queryInterface.changeColumn('users', 'email', {
        type: DataTypes.STRING,
        allowNull: false,
      });

      await queryInterface.changeColumn('users', 'email', {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true,
      });

      const table = await queryInterface.describeTable('users');
      expect(table.email.allowNull).to.equal(true);
      expect(await getUniqueIndexes('users', 'email')).to.have.length(1);
    });

    if (dialect === 'db2') {
      // REORG TABLE commits the current transaction
      it('does not reorganize the table inside of a transaction', async () => {
        const transaction = await sequelize.startUnmanagedTransaction();
        try {
          await queryInterface.bulkInsert('users', [{ email: 'a@example.com' }], {
            transaction,
          });

          await expect(
            queryInterface.changeColumn(
              'users',
              'email',
              { type: DataTypes.STRING, allowNull: false, unique: true },
              { transaction },
            ),
          ).to.be.rejectedWith('needs to be reorganized (REORG TABLE)');
        } finally {
          await transaction.rollback();
        }

        const [row] = await sequelize.query<{ count: number | string }>(
          'SELECT COUNT(*) AS "count" FROM "users"',
          { type: QueryTypes.SELECT },
        );
        expect(Number(row.count)).to.equal(0);
      });
    }

    if (['mysql', 'mssql', 'db2', 'ibmi', 'oracle'].includes(dialect)) {
      it('throws a clear error before changing the column if its type cannot be unique', async () => {
        const tableBefore = await queryInterface.describeTable('users');

        await expect(
          queryInterface.changeColumn('users', 'email', {
            type: DataTypes.TEXT,
            unique: true,
          }),
        ).to.be.rejectedWith(
          Error,
          `Column "email" cannot be unique: ${dialect} does not support unique constraints on`,
        );

        const tableAfter = await queryInterface.describeTable('users');
        expect(tableAfter.email.type).to.equal(tableBefore.email.type);
      });
    }

    // https://github.com/sequelize/sequelize/issues/17978
    it('does not add a second unique key if the column is already unique', async () => {
      const attribute = { type: DataTypes.STRING, unique: true };
      await queryInterface.changeColumn('users', 'email', attribute);
      await queryInterface.changeColumn('users', 'email', attribute);
      await queryInterface.changeColumn('users', 'email', attribute);

      expect(await getUniqueIndexes('users', 'email')).to.have.length(1);
      expect(await getUniqueConstraints('users', 'email')).to.have.length.at.most(1);
    });

    it('does not add a unique key if the column already has a unique index', async () => {
      await queryInterface.addIndex('users', {
        fields: ['email'],
        unique: true,
        name: 'users_email_unique_index',
      });

      await queryInterface.changeColumn('users', 'email', {
        type: DataTypes.STRING,
        unique: true,
      });

      const indexes = await getUniqueIndexes('users', 'email');
      expect(indexes.map(index => index.name)).to.deep.equal(['users_email_unique_index']);
    });

    it('does not add a unique key if the column was created unique', async () => {
      await queryInterface.dropTable('users');
      await queryInterface.createTable('users', {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
        // Db2 does not accept unique constraints on nullable columns
        email: { type: DataTypes.STRING, allowNull: false, unique: true },
      });

      expect(await getUniqueIndexes('users', 'email')).to.have.length(1);

      await queryInterface.changeColumn('users', 'email', {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      });

      expect(await getUniqueIndexes('users', 'email')).to.have.length(1);
    });

    it('rejects named and composite unique keys', async () => {
      for (const unique of ['users_full_name_unique', { name: 'users_full_name_unique' }]) {
        await expect(
          queryInterface.changeColumn('users', 'firstName', {
            type: DataTypes.STRING,
            unique,
          }),
        ).to.be.rejectedWith(TypeError, 'queryInterface.changeColumn only accepts "unique: true"');
      }

      expect(await getUniqueIndexes('users', 'firstName')).to.have.length(0);
    });

    if (['postgres', 'mysql', 'mariadb', 'sqlite3', 'mssql', 'oracle'].includes(dialect)) {
      it('does not change the column if the unique key cannot be added', async () => {
        await queryInterface.bulkInsert('users', [
          { email: 'a@example.com' },
          { email: 'a@example.com' },
        ]);

        const promise = queryInterface.changeColumn('users', 'email', {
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

        const table = await queryInterface.describeTable('users');
        expect(table.email.allowNull).to.equal(true);
        expect(await getUniqueIndexes('users', 'email')).to.have.length(0);
      });
    }

    if (dialect === 'postgres') {
      it('does not count partial unique indexes and unique indexes with expressions', async () => {
        await sequelize.query(
          'CREATE UNIQUE INDEX "users_email_partial" ON "users" ("email") WHERE "firstName" IS NULL',
        );
        await sequelize.query(
          'CREATE UNIQUE INDEX "users_email_lower_name" ON "users" ("email", lower("lastName"))',
        );

        await queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
          unique: true,
        });

        await queryInterface.bulkInsert('users', [
          { email: 'a@example.com', firstName: 'a', lastName: 'a' },
        ]);
        await expect(
          queryInterface.bulkInsert('users', [
            { email: 'a@example.com', firstName: 'b', lastName: 'b' },
          ]),
        ).to.be.rejectedWith(UniqueConstraintError);
      });
    }

    if (['postgres', 'sqlite3'].includes(dialect)) {
      it('adds a unique key if the column only has a partial unique index', async () => {
        await queryInterface.addIndex('users', ['email'], {
          unique: true,
          where: { firstName: 'a' },
        });

        await queryInterface.changeColumn('users', 'email', {
          type: DataTypes.STRING,
          unique: true,
        });

        await queryInterface.bulkInsert('users', [{ email: 'a@example.com', firstName: 'b' }]);
        await expect(
          queryInterface.bulkInsert('users', [{ email: 'a@example.com', firstName: 'c' }]),
        ).to.be.rejectedWith(UniqueConstraintError);
      });
    }

    it('does not remove the unique key when unique is not set', async () => {
      await queryInterface.changeColumn('users', 'email', {
        type: DataTypes.STRING,
        unique: true,
      });

      await queryInterface.changeColumn('users', 'email', {
        type: DataTypes.STRING,
      });

      expect(await getUniqueIndexes('users', 'email')).to.have.length(1);
    });
  });

  describe('should support foreign keys', () => {
    beforeEach(async () => {
      await queryInterface.createTable('users', {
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

      await queryInterface.createTable('level', {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
      });
    });

    it('able to change column to foreign key', async () => {
      const foreignKeys = await queryInterface.showConstraints('users', {
        constraintType: 'FOREIGN KEY',
      });
      expect(foreignKeys).to.be.an('array');
      expect(foreignKeys).to.be.empty;

      await queryInterface.changeColumn('users', 'level_id', {
        type: DataTypes.INTEGER,
        references: {
          table: 'level',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      });

      const newForeignKeys = await queryInterface.showConstraints('users', {
        constraintType: 'FOREIGN KEY',
      });
      expect(newForeignKeys).to.be.an('array');
      expect(newForeignKeys).to.have.lengthOf(1);
      expect(newForeignKeys[0].columnNames).to.deep.equal(['level_id']);
    });

    it('able to change column property without affecting other properties', async () => {
      // 1. look for users table information
      // 2. change column level_id on users to have a Foreign Key
      // 3. look for users table Foreign Keys information
      // 4. change column level_id AGAIN to allow null values
      // 5. look for new foreign keys information
      // 6. look for new table structure information
      // 7. compare foreign keys and tables(before and after the changes)
      const firstTable = await queryInterface.describeTable({
        tableName: 'users',
      });

      await queryInterface.changeColumn('users', 'level_id', {
        type: DataTypes.INTEGER,
        references: {
          table: 'level',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      });

      const keys = await queryInterface.showConstraints('users', {
        constraintType: 'FOREIGN KEY',
      });
      const firstForeignKeys = keys;

      await queryInterface.changeColumn('users', 'level_id', {
        type: DataTypes.INTEGER,
        allowNull: true,
      });

      const newForeignKeys = await queryInterface.showConstraints('users', {
        constraintType: 'FOREIGN KEY',
      });
      expect(firstForeignKeys.length).to.equal(newForeignKeys.length);
      expect(firstForeignKeys[0].columnNames).to.deep.equal(['level_id']);
      expect(firstForeignKeys[0].columnNames).to.deep.equal(newForeignKeys[0].columnNames);

      const describedTable = await queryInterface.describeTable({
        tableName: 'users',
      });

      expect(describedTable.level_id).to.have.property('allowNull');
      expect(describedTable.level_id.allowNull).to.not.equal(firstTable.level_id.allowNull);
      expect(describedTable.level_id.allowNull).to.equal(true);
    });

    if (!['db2', 'ibmi', 'sqlite3', 'oracle'].includes(dialect)) {
      it('should change the comment of column', async () => {
        const describedTable = await queryInterface.describeTable({
          tableName: 'users',
        });

        expect(describedTable.level_id.comment).to.equal(null);

        await queryInterface.changeColumn('users', 'level_id', {
          type: DataTypes.INTEGER,
          comment: 'FooBar',
        });

        const describedTable2 = await queryInterface.describeTable({ tableName: 'users' });
        expect(describedTable2.level_id.comment).to.equal('FooBar');
      });
    }
  });

  // SQLite recreates the table to change a column, which must not lose indexes, foreign keys or rows.
  // Db2 does not accept unique constraints on nullable columns
  if (dialect !== 'db2') {
    it('should not lose indexes & unique constraints when adding or modifying columns', async () => {
      await queryInterface.createTable('foos', {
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

      await queryInterface.addIndex('foos', ['birthday']);
      const initialIndexes = await queryInterface.showIndex('foos');
      let table = await queryInterface.describeTable('foos');
      expect(await getUniqueIndexes('foos', 'email')).to.have.length(
        1,
        '(0) email column should be unique',
      );
      expect(await getUniqueIndexes('foos', 'name')).to.have.length(
        1,
        '(0) name column should be unique',
      );

      await queryInterface.addColumn('foos', 'phone', {
        type: DataTypes.STRING,
        defaultValue: null,
        allowNull: true,
      });

      expect(await queryInterface.showIndex('foos')).to.deep.equal(
        initialIndexes,
        'addColumn should not modify indexes',
      );

      table = await queryInterface.describeTable('foos');
      expect(table.phone.allowNull).to.equal(true, '(1) phone column should allow null values');
      expect(await getUniqueIndexes('foos', 'email')).to.have.length(
        1,
        '(1) email column should remain unique',
      );
      expect(await getUniqueIndexes('foos', 'name')).to.have.length(
        1,
        '(1) name column should remain unique',
      );

      await queryInterface.changeColumn('foos', 'email', {
        type: DataTypes.STRING,
        allowNull: true,
      });

      expect(await queryInterface.showIndex('foos')).to.deep.equal(
        initialIndexes,
        'changeColumn should not modify indexes',
      );

      table = await queryInterface.describeTable('foos');
      expect(table.email.allowNull).to.equal(true, '(2) email column should allow null values');
      expect(await getUniqueIndexes('foos', 'email')).to.have.length(
        1,
        '(2) email column should remain unique',
      );
      expect(await getUniqueIndexes('foos', 'name')).to.have.length(
        1,
        '(2) name column should remain unique',
      );
    });
  }

  if (['mssql', 'postgres', 'sqlite3'].includes(dialect)) {
    it('should keep partial unique indexes partial when changing or removing other columns', async () => {
      await queryInterface.createTable('items', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        code: { type: DataTypes.STRING, allowNull: false },
        active: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        price: { type: DataTypes.INTEGER },
      });
      await queryInterface.addIndex('items', ['code'], {
        unique: true,
        where: { active: 1 },
      });

      await queryInterface.changeColumn('items', 'price', {
        type: DataTypes.INTEGER,
        allowNull: false,
      });
      await queryInterface.removeColumn('items', 'price');

      await queryInterface.bulkInsert('items', [
        { code: 'a', active: 0 },
        { code: 'a', active: 0 },
        { code: 'a', active: 1 },
      ]);
      await expect(
        queryInterface.bulkInsert('items', [{ code: 'a', active: 1 }]),
      ).to.be.rejectedWith(UniqueConstraintError);
    });
  }

  // The other dialects make the column nullable if allowNull is not set
  if (dialect === 'sqlite3') {
    it('should add unique constraints to 2 columns and keep allowNull', async () => {
      await queryInterface.createTable(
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

      await queryInterface.changeColumn('Foos', 'name', {
        type: DataTypes.STRING,
        unique: true,
      });
      await queryInterface.changeColumn('Foos', 'email', {
        type: DataTypes.STRING,
        unique: true,
      });

      const table = await queryInterface.describeTable({
        tableName: 'Foos',
      });
      expect(table.name.allowNull).to.equal(false);
      expect(await getUniqueIndexes('Foos', 'name')).to.have.length(1);
      expect(table.email.allowNull).to.equal(true);
      expect(await getUniqueIndexes('Foos', 'email')).to.have.length(1);
    });
  }

  it('should not remove foreign keys when adding or modifying columns', async () => {
    const Task = sequelize.define('Task', { title: DataTypes.STRING });
    const User = sequelize.define('User', { username: DataTypes.STRING });

    User.hasOne(Task);

    await User.sync({ force: true });
    await Task.sync({ force: true });

    await queryInterface.addColumn('Tasks', 'bar', DataTypes.INTEGER);
    let refs = await queryInterface.showConstraints(Task, {
      constraintType: 'FOREIGN KEY',
    });
    expect(refs.length).to.equal(1, 'should keep foreign key after adding column');
    expect(refs[0].columnNames).to.deep.equal(['userId']);
    expect(refs[0].referencedTableName).to.equal('Users');
    expect(refs[0].referencedColumnNames).to.deep.equal(['id']);

    await queryInterface.changeColumn('Tasks', 'bar', DataTypes.STRING);
    refs = await queryInterface.showConstraints(Task, { constraintType: 'FOREIGN KEY' });
    expect(refs.length).to.equal(1, 'should keep foreign key after changing column');
    expect(refs[0].columnNames).to.deep.equal(['userId']);
    expect(refs[0].referencedTableName).to.equal('Users');
    expect(refs[0].referencedColumnNames).to.deep.equal(['id']);

    if (dialect === 'ibmi') {
      // IBM i does not support renaming columns
      return;
    }

    await queryInterface.renameColumn('Tasks', 'bar', 'foo');
    refs = await queryInterface.showConstraints(Task, { constraintType: 'FOREIGN KEY' });
    expect(refs.length).to.equal(1, 'should keep foreign key after renaming column');
    expect(refs[0].columnNames).to.deep.equal(['userId']);
    expect(refs[0].referencedTableName).to.equal('Users');
    expect(refs[0].referencedColumnNames).to.deep.equal(['id']);
  });

  // SQL Server does not accept a second cascading foreign key on the same column
  if (sequelize.dialect.supports.constraints.onUpdate && dialect !== 'mssql') {
    it('should retain ON UPDATE and ON DELETE constraints after a column is changed', async () => {
      await queryInterface.createTable('level', {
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

      await queryInterface.createTable('users', {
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

      const expectCascadingForeignKey = async () => {
        const foreignKeys = await queryInterface.showConstraints('users', {
          constraintType: 'FOREIGN KEY',
        });
        expect(foreignKeys).to.not.be.empty;
        for (const foreignKey of foreignKeys) {
          expect(foreignKey).to.include({ deleteAction: 'CASCADE', updateAction: 'CASCADE' });
        }
      };

      await queryInterface.changeColumn('users', 'name', {
        type: DataTypes.STRING,
        allowNull: false,
      });

      await expectCascadingForeignKey();

      await queryInterface.changeColumn('users', 'level_id', {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
          key: 'id',
          table: 'level',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      });

      await expectCascadingForeignKey();
    });
  }

  it('should change columns with foreign key constraints without data loss', async () => {
    await queryInterface.createTable('level', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
    });

    await queryInterface.createTable('users', {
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

    await queryInterface.bulkInsert('level', levels);
    await queryInterface.bulkInsert('users', users);

    await queryInterface.changeColumn('level', 'name', {
      type: DataTypes.STRING,
      allowNull: true,
    });

    const userRows = await queryInterface.select(null, 'users', {});

    expect(userRows).to.have.length(users.length, 'user records should be unaffected');
  });

  if (dialect === 'sqlite3') {
    it('keeps the default values of the other columns when the table is recreated', async () => {
      await sequelize.queryRaw(
        "CREATE TABLE `events` (`id` INTEGER PRIMARY KEY, `title` TEXT DEFAULT 'it''s on', `keyword` TEXT DEFAULT 'CURRENT_TIMESTAMP', `status` TEXT DEFAULT \"draft\", `place` TEXT DEFAULT café, `kind` TEXT DEFAULT [public], `createdAt` TEXT DEFAULT CURRENT_TIMESTAMP, `year` INTEGER DEFAULT (1000 + 1000), `active` TINYINT(1) DEFAULT 1, `price` INTEGER, `obsolete` INTEGER)",
      );

      await queryInterface.changeColumn('events', 'price', { type: DataTypes.STRING });
      await queryInterface.removeColumn('events', 'obsolete');
      await queryInterface.bulkInsert('events', [{ id: 1 }]);

      const events: Array<Record<string, any>> = await queryInterface.select(null, 'events', {});
      const [{ createdAt, ...event }] = events;
      expect(createdAt).to.match(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
      expect(event).to.deep.equal({
        id: 1,
        title: "it's on",
        keyword: 'CURRENT_TIMESTAMP',
        status: 'draft',
        place: 'café',
        kind: 'public',
        year: 2000,
        active: 1,
        price: null,
      });
    });
  }
});

/**
 * Returns the unique indexes that cover exactly the given column (excluding the primary key).
 * Unique constraints are backed by a unique index in all dialects tested here,
 * so this also counts unique constraints.
 *
 * @param tableName
 * @param columnName
 */
async function getUniqueIndexes(tableName: string, columnName: string) {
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
 * @param tableName
 * @param columnName
 */
async function getUniqueConstraints(tableName: string, columnName: string) {
  const constraints = await queryInterface.showConstraints(tableName, {
    constraintType: 'UNIQUE',
  });

  return constraints.filter(constraint => isEqual(constraint.columnNames, [columnName]));
}
