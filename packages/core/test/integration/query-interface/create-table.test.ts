import type { ColumnDescription } from '@sequelize/core';
import { DataTypes, UniqueConstraintError } from '@sequelize/core';
import type { PostgresColumnDescription } from '@sequelize/postgres';
import { expect } from 'chai';
import { getTestDialect, sequelize } from '../support.js';

const { queryInterface } = sequelize;
const dialect = getTestDialect();

function expectEnumValues(column: ColumnDescription, values: string[]) {
  if (sequelize.dialect.supports.dataTypes.ENUM.namedType) {
    expect((column as PostgresColumnDescription).special).to.deep.equal(values);
  }
}

describe('QueryInterface#createTable', () => {
  it('should create a auto increment primary key', async () => {
    await queryInterface.createTable('TableWithPK', {
      table_id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
    });

    const result = await queryInterface.describeTable('TableWithPK');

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
  if (sequelize.dialect.supports.createTable.uniqueKeys) {
    it('should create unique constraint with uniqueKeys', async () => {
      await queryInterface.createTable(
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

      const indexes = (await queryInterface.showIndex('MyTable'))
        .filter(index => !index.primary)
        .sort((a: any, b) => a.name.localeCompare(b.name));

      for (const index of indexes) {
        index.fields.sort((a: any, b) => a.attribute.localeCompare(b.attribute));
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

    it(`adds a unique constraint to ${typeName} columns with the unique option`, async () => {
      await queryInterface.createTable('unique_values', {
        id: { type: DataTypes.INTEGER, primaryKey: true },
        // Db2 does not accept unique constraints on nullable columns
        value: { type, allowNull: false, unique: true },
      });

      await queryInterface.bulkInsert('unique_values', [{ id: 1, value }]);
      await expect(
        queryInterface.bulkInsert('unique_values', [{ id: 2, value }]),
      ).to.be.rejectedWith(UniqueConstraintError);
    });
  }

  const typesThatCannotBeUnique = {
    TEXT: { type: DataTypes.TEXT, dialects: ['mysql', 'mssql', 'db2', 'ibmi', 'oracle'] },
    BLOB: { type: DataTypes.BLOB, dialects: ['mysql', 'mssql', 'db2', 'ibmi', 'oracle'] },
    JSON: { type: DataTypes.JSON, dialects: ['postgres', 'mysql', 'mssql', 'oracle'] },
  };

  for (const [typeName, { dialects, type }] of Object.entries(typesThatCannotBeUnique)) {
    if (typeName === 'JSON' && !sequelize.dialect.supports.dataTypes.JSON) {
      continue;
    }

    if (!dialects.includes(dialect)) {
      it(`creates unique ${typeName} columns`, async () => {
        await queryInterface.createTable('unique_values', {
          id: { type: DataTypes.INTEGER, primaryKey: true },
          value: { type, allowNull: false, unique: true },
        });

        expect(await queryInterface.tableExists('unique_values')).to.equal(true);
      });

      continue;
    }

    it(`throws a clear error for unique ${typeName} columns`, async () => {
      await expect(
        queryInterface.createTable('unique_values', {
          id: { type: DataTypes.INTEGER, primaryKey: true },
          value: { type, allowNull: false, unique: true },
        }),
      ).to.be.rejectedWith(
        Error,
        `Column "value" cannot be unique: ${dialect} does not support unique constraints on`,
      );
      expect(await queryInterface.tableExists('unique_values')).to.equal(false);
    });

    it(`throws a clear error for unique keys on ${typeName} columns`, async () => {
      await expect(
        queryInterface.createTable(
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
      expect(await queryInterface.tableExists('unique_values')).to.equal(false);
    });
  }

  if (sequelize.dialect.supports.schemas) {
    it('should work with schemas', async () => {
      await sequelize.createSchema('hero');

      await queryInterface.createTable(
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
    it('should work with enums (1)', async () => {
      await queryInterface.createTable('SomeTable', {
        someEnum: DataTypes.ENUM('value1', 'value2', 'value3'),
      });

      const table = await queryInterface.describeTable('SomeTable');
      expectEnumValues(table.someEnum, ['value1', 'value2', 'value3']);
    });

    it('should work with enums (2)', async () => {
      await queryInterface.createTable('SomeTable', {
        someEnum: {
          type: DataTypes.ENUM(['value1', 'value2', 'value3']),
        },
      });

      const table = await queryInterface.describeTable('SomeTable');
      expectEnumValues(table.someEnum, ['value1', 'value2', 'value3']);
    });

    it('should work with enums (3)', async () => {
      await queryInterface.createTable('SomeTable', {
        someEnum: {
          type: DataTypes.ENUM(['value1', 'value2', 'value3']),
          field: 'otherName',
        },
      });

      const table = await queryInterface.describeTable('SomeTable');
      expectEnumValues(table.otherName, ['value1', 'value2', 'value3']);
    });

    if (sequelize.dialect.supports.schemas) {
      it('should work with enums (4, schemas)', async () => {
        await queryInterface.createSchema('archive');

        await queryInterface.createTable(
          { tableName: 'SomeTable', schema: 'archive' },
          {
            someEnum: {
              type: DataTypes.ENUM(['value1', 'value2', 'value3']),
              field: 'otherName',
            },
          },
        );

        const table = await queryInterface.describeTable({
          tableName: 'SomeTable',
          schema: 'archive',
        });
        expectEnumValues(table.otherName, ['value1', 'value2', 'value3']);
      });
    }

    it('should work with enums (5)', async () => {
      await queryInterface.createTable('SomeTable', {
        someEnum: {
          type: DataTypes.ENUM(['COMMENT']),
          comment: 'special enum col',
        },
      });

      const table = await queryInterface.describeTable('SomeTable');
      expectEnumValues(table.someEnum, ['COMMENT']);
      if (sequelize.dialect.supports.dataTypes.ENUM.namedType) {
        expect(table.someEnum.comment).to.equal('special enum col');
      }
    });

    it('should work with multiple enums', async () => {
      await queryInterface.createTable('SomeTable', {
        someEnum: DataTypes.ENUM('value1', 'value2', 'value3'),
      });

      // Drop the table, this will leave the enum type behind
      await queryInterface.dropTable('SomeTable');

      // Create the table again with a second enum this time
      await queryInterface.createTable('SomeTable', {
        someEnum: DataTypes.ENUM('value1', 'value2', 'value3'),
        someOtherEnum: DataTypes.ENUM('otherValue1', 'otherValue2', 'otherValue3'),
      });

      const table = await queryInterface.describeTable('SomeTable');
      expectEnumValues(table.someEnum, ['value1', 'value2', 'value3']);
      expectEnumValues(table.someOtherEnum, ['otherValue1', 'otherValue2', 'otherValue3']);
    });
  });

  it('applies the default value and nullability of enum and boolean columns', async () => {
    await queryInterface.createTable('tasks', {
      id: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false },
      status: {
        type: DataTypes.ENUM(['pending', 'complete']),
        allowNull: false,
        defaultValue: 'pending',
      },
      urgent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    });

    await queryInterface.insert(null, 'tasks', { id: 1 });

    const Task = sequelize.define(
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

    const description = await queryInterface.describeTable('tasks');
    expect(description.status.allowNull).to.equal(false);
    expect(description.urgent.allowNull).to.equal(false);
  });
});
