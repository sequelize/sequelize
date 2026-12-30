import { DataTypes, UniqueConstraintError } from '@sequelize/core';
import { expect } from 'chai';
import * as Support from '../support.js';

const dialect = Support.getTestDialect();

describe(Support.getTestDialectTeaser('QueryInterface'), () => {
  beforeEach(function () {
    this.queryInterface = this.sequelize.queryInterface;
  });

  describe('createTable', () => {
    it('should create a auto increment primary key', async function () {
      await this.queryInterface.createTable('TableWithPK', {
        table_id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
      });

      const result = await this.queryInterface.describeTable('TableWithPK');

      if (['mssql', 'mysql', 'mariadb'].includes(dialect)) {
        expect(result.table_id.autoIncrement).to.be.true;
      } else if (dialect === 'postgres') {
        expect(result.table_id.defaultValue).to.equal(
          'nextval("TableWithPK_table_id_seq"::regclass)',
        );
      }
    });

    // SQLITE does not respect the index name when the index is created through CREATE TABLE
    // As such, Sequelize's createTable does not add the constraint in the Sequelize Dialect.
    // Instead, `sequelize.sync` calls CREATE INDEX after the table has been created,
    // as that query *does* respect the index name.
    if (dialect !== 'sqlite3') {
      it('should create unique constraint with uniqueKeys', async function () {
        await this.queryInterface.createTable(
          'MyTable',
          {
            id: {
              type: DataTypes.INTEGER,
              primaryKey: true,
              autoIncrement: true,
            },
            name: {
              type: DataTypes.STRING,
            },
            email: {
              type: DataTypes.STRING,
            },
          },
          {
            uniqueKeys: {
              myCustomIndex: {
                fields: ['name', 'email'],
              },
              myOtherIndex: {
                fields: ['name'],
              },
            },
          },
        );

        const indexes = (await this.queryInterface.showIndex('MyTable'))
          .filter((index: any) => !index.primary)
          .sort((a: any, b: any) => a.name.localeCompare(b.name));

        for (const index of indexes) {
          index.fields.sort((a: any, b: any) => a.attribute.localeCompare(b.attribute));
        }

        // name + email
        expect(indexes[0].unique).to.be.true;
        expect(indexes[0].fields[0].attribute).to.equal('email');
        expect(indexes[0].fields[1].attribute).to.equal('name');

        // name
        expect(indexes[1].unique).to.be.true;
        expect(indexes[1].fields[0].attribute).to.equal('name');
      });
    }

    const uniqueColumnTypes = {
      STRING: { type: DataTypes.STRING, value: 'a' },
      BOOLEAN: { type: DataTypes.BOOLEAN, value: true },
      ENUM: { type: DataTypes.ENUM('a', 'b'), value: 'a' },
    };

    for (const [typeName, { type, value }] of Object.entries(uniqueColumnTypes)) {
      // Snowflake does not enforce unique constraints.
      // TODO: mssql ignores "unique" on ENUM columns
      if (dialect === 'snowflake' || (typeName === 'ENUM' && dialect === 'mssql')) {
        continue;
      }

      it(`adds a unique constraint to ${typeName} columns with the unique option`, async function () {
        await this.queryInterface.createTable('unique_values', {
          id: { type: DataTypes.INTEGER, primaryKey: true },
          // Db2 does not accept unique constraints on nullable columns
          value: { type, allowNull: false, unique: true },
        });

        await this.queryInterface.bulkInsert('unique_values', [{ id: 1, value }]);
        await expect(
          this.queryInterface.bulkInsert('unique_values', [{ id: 2, value }]),
        ).to.be.rejectedWith(UniqueConstraintError);
      });
    }

    const typesThatCannotBeUnique = {
      TEXT: { type: DataTypes.TEXT, dialects: ['mysql', 'mssql', 'db2', 'ibmi', 'oracle'] },
      BLOB: { type: DataTypes.BLOB, dialects: ['mysql', 'mssql', 'db2', 'ibmi', 'oracle'] },
      JSON: { type: DataTypes.JSON, dialects: ['postgres', 'mysql', 'mssql', 'oracle'] },
    };

    for (const [typeName, { dialects, type }] of Object.entries(typesThatCannotBeUnique)) {
      if (typeName === 'JSON' && !Support.sequelize.dialect.supports.dataTypes.JSON) {
        continue;
      }

      if (!dialects.includes(dialect)) {
        it(`creates unique ${typeName} columns`, async function () {
          await this.queryInterface.createTable('unique_values', {
            id: { type: DataTypes.INTEGER, primaryKey: true },
            value: { type, allowNull: false, unique: true },
          });

          expect(await this.queryInterface.tableExists('unique_values')).to.equal(true);
        });

        continue;
      }

      it(`throws a clear error for unique ${typeName} columns`, async function () {
        await expect(
          this.queryInterface.createTable('unique_values', {
            id: { type: DataTypes.INTEGER, primaryKey: true },
            value: { type, allowNull: false, unique: true },
          }),
        ).to.be.rejectedWith(
          Error,
          `Column "value" cannot be unique: ${dialect} does not support unique constraints on`,
        );
        expect(await this.queryInterface.tableExists('unique_values')).to.equal(false);
      });

      it(`throws a clear error for unique keys on ${typeName} columns`, async function () {
        await expect(
          this.queryInterface.createTable(
            'unique_values',
            {
              id: { type: DataTypes.INTEGER, primaryKey: true },
              value: { type, allowNull: false },
            },
            { uniqueKeys: { unique_values_value: { fields: ['value'] } } },
          ),
        ).to.be.rejectedWith(
          Error,
          `Column "value" cannot be unique: ${dialect} does not support unique constraints on`,
        );
        expect(await this.queryInterface.tableExists('unique_values')).to.equal(false);
      });
    }

    if (Support.sequelize.dialect.supports.schemas) {
      it('should work with schemas', async function () {
        await this.sequelize.createSchema('hero');

        await this.queryInterface.createTable(
          { tableName: 'User', schema: 'hero' },
          {
            name: {
              type: DataTypes.STRING,
            },
          },
        );
      });
    }

    describe('enums', () => {
      it('should work with enums (1)', async function () {
        await this.queryInterface.createTable('SomeTable', {
          someEnum: DataTypes.ENUM('value1', 'value2', 'value3'),
        });

        const table = await this.queryInterface.describeTable('SomeTable');
        if (dialect.includes('postgres')) {
          expect(table.someEnum.special).to.deep.equal(['value1', 'value2', 'value3']);
        }
      });

      it('should work with enums (2)', async function () {
        await this.queryInterface.createTable('SomeTable', {
          someEnum: {
            type: DataTypes.ENUM(['value1', 'value2', 'value3']),
          },
        });

        const table = await this.queryInterface.describeTable('SomeTable');
        if (dialect.includes('postgres')) {
          expect(table.someEnum.special).to.deep.equal(['value1', 'value2', 'value3']);
        }
      });

      it('should work with enums (3)', async function () {
        await this.queryInterface.createTable('SomeTable', {
          someEnum: {
            type: DataTypes.ENUM(['value1', 'value2', 'value3']),
            field: 'otherName',
          },
        });

        const table = await this.queryInterface.describeTable('SomeTable');
        if (dialect.includes('postgres')) {
          expect(table.otherName.special).to.deep.equal(['value1', 'value2', 'value3']);
        }
      });

      if (Support.sequelize.dialect.supports.schemas) {
        it('should work with enums (4, schemas)', async function () {
          await this.queryInterface.createSchema('archive');

          await this.queryInterface.createTable(
            { tableName: 'SomeTable', schema: 'archive' },
            {
              someEnum: {
                type: DataTypes.ENUM(['value1', 'value2', 'value3']),
                field: 'otherName',
              },
            },
          );

          const table = await this.queryInterface.describeTable({
            tableName: 'SomeTable',
            schema: 'archive',
          });
          if (dialect.includes('postgres')) {
            expect(table.otherName.special).to.deep.equal(['value1', 'value2', 'value3']);
          }
        });
      }

      it('should work with enums (5)', async function () {
        await this.queryInterface.createTable('SomeTable', {
          someEnum: {
            type: DataTypes.ENUM(['COMMENT']),
            comment: 'special enum col',
          },
        });

        const table = await this.queryInterface.describeTable('SomeTable');
        if (dialect.includes('postgres')) {
          expect(table.someEnum.special).to.deep.equal(['COMMENT']);
          expect(table.someEnum.comment).to.equal('special enum col');
        }
      });

      it('should work with multiple enums', async function () {
        await this.queryInterface.createTable('SomeTable', {
          someEnum: DataTypes.ENUM('value1', 'value2', 'value3'),
        });

        // Drop the table, this will leave the enum type behind
        await this.queryInterface.dropTable('SomeTable');

        // Create the table again with a second enum this time
        await this.queryInterface.createTable('SomeTable', {
          someEnum: DataTypes.ENUM('value1', 'value2', 'value3'),
          someOtherEnum: DataTypes.ENUM('otherValue1', 'otherValue2', 'otherValue3'),
        });

        const table = await this.queryInterface.describeTable('SomeTable');
        if (dialect.includes('postgres')) {
          expect(table.someEnum.special).to.deep.equal(['value1', 'value2', 'value3']);
          expect(table.someOtherEnum.special).to.deep.equal([
            'otherValue1',
            'otherValue2',
            'otherValue3',
          ]);
        }
      });
    });
  });
});

describe('QueryInterface#createTable', () => {
  it('applies the default value and nullability of enum and boolean columns', async () => {
    await Support.sequelize.queryInterface.createTable('tasks', {
      id: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false },
      status: {
        type: DataTypes.ENUM(['pending', 'complete']),
        allowNull: false,
        defaultValue: 'pending',
      },
      urgent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    });

    await Support.sequelize.queryInterface.insert(null, 'tasks', { id: 1 });

    const Task = Support.sequelize.define(
      'Task',
      {
        id: { type: DataTypes.INTEGER, primaryKey: true },
        status: DataTypes.ENUM(['pending', 'complete']),
        urgent: DataTypes.BOOLEAN,
      },
      { tableName: 'tasks', timestamps: false },
    );

    const task = await Task.findOne({ rejectOnEmpty: true });
    expect(task.toJSON()).to.deep.equal({ id: 1, status: 'pending', urgent: true });

    const description = await Support.sequelize.queryInterface.describeTable('tasks');
    expect(description.status.allowNull).to.equal(false);
    expect(description.urgent.allowNull).to.equal(false);
  });
});
