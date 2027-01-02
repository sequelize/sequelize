import { DataTypes } from '@sequelize/core';
import type { PostgresColumnDescription, PostgresQueryInterface } from '@sequelize/postgres';
import { expect } from 'chai';
import {
  allowDeprecationsInSuite,
  expectPerDialect,
  getTestDialect,
  sequelize,
} from '../support.js';

const { queryInterface } = sequelize;
const dialect = getTestDialect();

describe('QueryInterface#describeTable', () => {
  allowDeprecationsInSuite(['SEQUELIZE0015']);

  if (sequelize.dialect.supports.schemas) {
    it('reads the metadata of the table with schema in object', async () => {
      const MyTable1 = sequelize.define('my_table', {
        username1: DataTypes.STRING,
      });

      const MyTable2 = sequelize.define(
        'my_table',
        {
          username2: DataTypes.STRING,
        },
        { schema: 'test_meta' },
      );

      await sequelize.createSchema('test_meta');
      await MyTable1.sync({ force: true });
      await MyTable2.sync({ force: true });
      const metadata0 = await queryInterface.describeTable({
        tableName: 'my_tables',
        schema: 'test_meta',
      });
      expect(metadata0.username2).not.to.be.undefined;
      const metadata = await queryInterface.describeTable('my_tables');
      expect(metadata.username1).not.to.be.undefined;
    });

    it('reads the metadata of the table with schema parameter', async () => {
      const MyTable1 = sequelize.define('my_table', {
        username1: DataTypes.STRING,
      });

      const MyTable2 = sequelize.define(
        'my_table',
        {
          username2: DataTypes.STRING,
        },
        { schema: 'test_meta' },
      );

      await sequelize.createSchema('test_meta');
      await MyTable1.sync({ force: true });
      await MyTable2.sync({ force: true });
      // @ts-expect-error -- deprecated, and not in the types
      const metadata0 = await queryInterface.describeTable('my_tables', 'test_meta');
      expect(metadata0.username2).not.to.be.undefined;
      const metadata = await queryInterface.describeTable('my_tables');
      expect(metadata.username1).not.to.be.undefined;
    });

    // https://github.com/sequelize/sequelize/issues/18379
    it('reads the comment of the requested schema when two schemas share a table name', async () => {
      const MyTable1 = sequelize.define('my_table', {
        username: { type: DataTypes.STRING, comment: 'default schema comment' },
      });

      const MyTable2 = sequelize.define(
        'my_table',
        {
          // Deliberately at the same ordinal position as MyTable1.username: the
          // comment lookup used to match on table name alone, so it saw both rows.
          username: { type: DataTypes.STRING, comment: 'test_meta schema comment' },
        },
        { schema: 'test_meta' },
      );

      await sequelize.createSchema('test_meta');
      await MyTable1.sync({ force: true });
      await MyTable2.sync({ force: true });

      const defaultSchema = await queryInterface.describeTable('my_tables');
      // @ts-expect-error -- deprecated, and not in the types
      const otherSchema = await queryInterface.describeTable('my_tables', 'test_meta');

      if (['postgres', 'mysql', 'mssql'].includes(dialect)) {
        expect(defaultSchema.username.comment).to.equal('default schema comment');
        expect(otherSchema.username.comment).to.equal('test_meta schema comment');
      }
    });

    if (sequelize.dialect.supports.dataTypes.ENUM.namedType) {
      it('reads the enum values of the requested schema when two schemas share a table name', async () => {
        const MyTable1 = sequelize.define('my_enum_table', {
          state: DataTypes.ENUM('one', 'two'),
        });

        const MyTable2 = sequelize.define(
          'my_enum_table',
          {
            state: DataTypes.ENUM('three', 'four', 'five'),
          },
          { schema: 'test_meta' },
        );

        await sequelize.createSchema('test_meta');
        await MyTable1.sync({ force: true });
        await MyTable2.sync({ force: true });

        const postgresQueryInterface = queryInterface as PostgresQueryInterface;
        const defaultSchema = await postgresQueryInterface.describeTable('my_enum_tables');
        const otherSchema = await postgresQueryInterface.describeTable({
          tableName: 'my_enum_tables',
          schema: 'test_meta',
        });

        expect(defaultSchema.state.special).to.deep.equal(['one', 'two']);
        expect(otherSchema.state.special).to.deep.equal(['three', 'four', 'five']);
      });
    }
  }

  it('rejects when no data is available', async () => {
    const table = sequelize.queryGenerator.extractTableDetails('_some_random_missing_table');
    await expect(queryInterface.describeTable(table)).to.be.rejectedWith(
      `No description found for table ${table.tableName}${table.schema ? ` in schema ${table.schema}` : ''}. Check the table name and schema; remember, they _are_ case sensitive.`,
    );
  });

  if (dialect === 'mssql') {
    it('reads the length of text columns', async () => {
      const User = sequelize.define('User', {
        username: DataTypes.STRING('MAX'),
        code: DataTypes.CHAR(10),
      });

      await User.sync({ force: true });
      const { username, code } = await queryInterface.describeTable(User);

      expect(username.type).to.equal('NVARCHAR(MAX)');
      expect(code.type).to.equal('CHAR(10)');
    });
  }

  const { HSTORE, RANGE } = sequelize.dialect.supports.dataTypes;
  if (HSTORE && RANGE) {
    it('reads the type of HSTORE and RANGE columns', async () => {
      const User = sequelize.define('User', {
        settings: DataTypes.HSTORE,
        coursePeriod: DataTypes.RANGE(DataTypes.DATE),
        availableAmount: DataTypes.RANGE,
      });

      await User.sync({ force: true });
      const { settings, coursePeriod, availableAmount } = await queryInterface.describeTable(User);

      expect(settings.type).to.equal('HSTORE');
      expect(coursePeriod.type).to.equal('TSTZRANGE');
      expect(availableAmount.type).to.equal('INT4RANGE');
    });
  }

  it('reads the metadata of the table', async () => {
    const Users = sequelize.define(
      '_Users',
      {
        username: DataTypes.STRING,
        city: {
          type: DataTypes.STRING,
          defaultValue: null,
          comment: 'Users City',
        },
        isAdmin: DataTypes.BOOLEAN,
        enumVals: DataTypes.ENUM('hello', 'world'),
      },
      { freezeTableName: true },
    );

    await Users.sync({ force: true });
    const metadata = await queryInterface.describeTable('_Users');
    const { city, enumVals, id, isAdmin, username } = metadata;

    expect(id.primaryKey).to.be.true;

    if (['mysql', 'mssql', 'db2'].includes(dialect)) {
      expect(id.autoIncrement).to.be.true;
    }

    expectPerDialect(() => username.type, {
      default: 'VARCHAR(255)',
      'db2 ibmi': 'VARCHAR',
      mssql: 'NVARCHAR(255)',
      oracle: 'NVARCHAR2',
      postgres: 'CHARACTER VARYING(255)',
      sqlite3: 'TEXT',
    });
    expect(username.allowNull).to.be.true;

    expectPerDialect<unknown>(() => username.defaultValue, {
      default: null,
      'oracle sqlite3': undefined,
    });

    if (dialect === 'sqlite3') {
      expect(city.defaultValue).to.be.null;
    }

    expectPerDialect(() => isAdmin.type, {
      default: 'TINYINT(1)',
      'db2 postgres': 'BOOLEAN',
      ibmi: 'SMALLINT',
      mssql: 'BIT',
      oracle: 'CHAR',
      sqlite3: 'INTEGER',
    });
    expect(isAdmin.allowNull).to.be.true;
    expectPerDialect<unknown>(() => isAdmin.defaultValue, {
      default: null,
      'oracle sqlite3': undefined,
    });

    if (sequelize.dialect.supports.dataTypes.ENUM.namedType) {
      expect((enumVals as PostgresColumnDescription).special).to.deep.equal(['hello', 'world']);
    } else if (dialect === 'mysql') {
      expect(enumVals.type).to.eql("ENUM('hello','world')");
    } else if (dialect === 'oracle') {
      expect(enumVals.type).to.eql('VARCHAR2');
    }

    if (['postgres', 'mysql', 'mssql'].includes(dialect)) {
      expect(city.comment).to.equal('Users City');
      expect(username.comment).to.equal(null);
    }
  });

  it('should correctly determine the primary key columns', async () => {
    const Country = sequelize.define(
      '_Country',
      {
        code: { type: DataTypes.STRING, primaryKey: true },
        name: { type: DataTypes.STRING, allowNull: false },
      },
      { freezeTableName: true },
    );
    const Alumni = sequelize.define(
      '_Alumni',
      {
        year: { type: DataTypes.INTEGER, primaryKey: true },
        num: { type: DataTypes.INTEGER, primaryKey: true },
        username: { type: DataTypes.STRING, allowNull: false, unique: true },
        dob: { type: DataTypes.DATEONLY, allowNull: false },
        dod: { type: DataTypes.DATEONLY, allowNull: true },
        city: { type: DataTypes.STRING, allowNull: false },
        ctrycod: {
          type: DataTypes.STRING,
          allowNull: false,
          references: { model: Country, key: 'code' },
        },
      },
      { freezeTableName: true },
    );

    await Country.sync({ force: true });
    const metacountry = await queryInterface.describeTable('_Country');
    expect(metacountry.code.primaryKey).to.eql(true);
    expect(metacountry.name.primaryKey).to.eql(false);

    await Alumni.sync({ force: true });
    const metalumni = await queryInterface.describeTable('_Alumni');
    expect(metalumni.year.primaryKey).to.eql(true);
    expect(metalumni.num.primaryKey).to.eql(true);
    expect(metalumni.username.primaryKey).to.eql(false);
    expect(metalumni.dob.primaryKey).to.eql(false);
    expect(metalumni.dod.primaryKey).to.eql(false);
    expect(metalumni.ctrycod.primaryKey).to.eql(false);
    expect(metalumni.city.primaryKey).to.eql(false);
  });

  it('should correctly return the columns when the table contains a dot in the name', async () => {
    const User = sequelize.define(
      'my.user',
      {
        name: DataTypes.STRING,
      },
      { freezeTableName: true },
    );

    await User.sync({ force: true });
    const metadata = await queryInterface.describeTable('my.user');

    expect(metadata).to.haveOwnProperty('name');
  });
});
