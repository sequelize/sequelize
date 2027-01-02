import { DataTypes, Deferrable, fn, literal, sql } from '@sequelize/core';
import type {
  AttributeToSqlInput,
  AttributeToSqlOptions,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/query-generator.internal-types.js';
import type { AbstractQueryGenerator } from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/query-generator.js';
import { expect } from 'chai';
import util from 'node:util';
import type { ExpectationRecord } from '../../support.js';
import {
  allowDeprecationsInSuite,
  createSequelizeInstance,
  createTester,
  expectPerDialect,
  sequelize,
} from '../../support.js';

const dialectSupports = sequelize.dialect.supports;

type Expectations = ExpectationRecord<string | string[]>;

function createAttributeTester(getQueryGenerator: () => AbstractQueryGenerator) {
  return createTester(
    (
      it,
      attribute: AttributeToSqlInput,
      expectations: Expectations,
      options?: AttributeToSqlOptions,
    ) => {
      it(
        util.inspect(attribute, { depth: 10 }) + (options ? `, ${util.inspect(options)}` : ''),
        () => {
          return expectPerDialect(
            () => getQueryGenerator().attributeToSql(attribute, options),
            expectations,
          );
        },
      );
    },
  );
}

describe('QueryGenerator#attributeToSql', () => {
  const testSql = createAttributeTester(() => sequelize.dialect.queryGenerator);

  testSql('INTEGER', {
    default: 'INTEGER',
    'mssql oracle': 'INTEGER NULL',
  });

  testSql(sequelize.normalizeDataType(DataTypes.INTEGER), {
    default: 'INTEGER',
    'mssql oracle': 'INTEGER NULL',
  });

  testSql(
    { type: 'INTEGER' },
    {
      default: 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.INTEGER) },
    {
      default: 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
    },
  );

  // TODO: an ENUM without a column name should not throw. mssql, db2, ibmi and oracle build the
  //  CHECK constraint out of `attribute.field`, which nothing guarantees is set when attributeToSql
  //  is called directly.
  testSql(
    { type: sequelize.normalizeDataType(DataTypes.ENUM('value1', 'value2')) },
    {
      default: new Error('quoteIdentifier received a non-string identifier: undefined'),
      'mariadb mysql postgres': "ENUM('value1', 'value2')",
      sqlite3: 'TEXT',
      snowflake: 'VARCHAR(255)',
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.ENUM('value1', 'value2')), field: 'foo' },
    {
      default: "ENUM('value1', 'value2')",
      'db2 ibmi': `VARCHAR(255) CHECK ("foo" IN('value1', 'value2'))`,
      mssql: "NVARCHAR(255) NULL CHECK ([foo] IN(N'value1', N'value2'))",
      sqlite3: 'TEXT',
      snowflake: 'VARCHAR(255)',
      oracle: `VARCHAR2(512) NULL CHECK ("foo" IN('value1', 'value2'))`,
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.ENUM('value1', 'value2')), field: 'foo' },
    {
      default: "ENUM('value1', 'value2')",
      'db2 ibmi': `VARCHAR(255) CHECK ("foo" IN('value1', 'value2'))`,
      mssql: "NVARCHAR(255) NULL CHECK ([foo] IN(N'value1', N'value2'))",
      sqlite3: 'TEXT',
      snowflake: 'VARCHAR(255)',
      oracle: `VARCHAR2(512) NULL CHECK ("foo" IN('value1', 'value2'))`,
    },
    { context: 'createTable' },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.ENUM('value1', 'value2')), field: 'foo' },
    {
      default: "ENUM('value1', 'value2')",
      'db2 ibmi': `VARCHAR(255) CHECK ("foo" IN('value1', 'value2'))`,
      mssql: "NVARCHAR(255) NULL CHECK ([foo] IN(N'value1', N'value2'))",
      sqlite3: 'TEXT',
      snowflake: 'VARCHAR(255)',
      oracle: `VARCHAR2(512) NULL CHECK ("foo" IN('value1', 'value2'))`,
    },
    { context: 'addColumn' },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.ENUM('value1', 'value2')), field: 'foo' },
    {
      default: "ENUM('value1', 'value2')",
      mssql: "NVARCHAR(255) NULL CHECK ([foo] IN(N'value1', N'value2'))",
      sqlite3: 'TEXT',
      snowflake: 'VARCHAR(255)',
      db2: `DATA TYPE VARCHAR(255) CHECK ("foo" IN('value1', 'value2'))`,
      ibmi: `VARCHAR(255) ADD CHECK ("foo" IN('value1', 'value2'))`,
      oracle: `VARCHAR2(512) NULL CHECK ("foo" IN('value1', 'value2'))`,
    },
    { context: 'changeColumn' },
  );

  testSql(
    { type: 'INTEGER', field: 'foo' },
    {
      default: 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
    },
  );

  testSql(
    { type: 'INTEGER', allowNull: false },
    {
      default: 'INTEGER NOT NULL',
    },
  );

  testSql(
    { type: 'INTEGER', allowNull: true },
    {
      default: 'INTEGER',
      'mariadb mssql mysql oracle': 'INTEGER NULL',
    },
  );

  testSql(
    { type: 'TIMESTAMP', allowNull: true },
    {
      default: 'TIMESTAMP',
      'mariadb mssql mysql oracle': 'TIMESTAMP NULL',
    },
  );

  testSql(
    { type: 'INTEGER', allowNull: true, primaryKey: true },
    {
      default: 'INTEGER PRIMARY KEY',
      db2: 'INTEGER NOT NULL PRIMARY KEY',
    },
  );

  testSql(
    { type: 'INTEGER PRIMARY KEY', allowNull: true },
    {
      default: 'INTEGER PRIMARY KEY',
      'mssql oracle': 'INTEGER PRIMARY KEY NULL',
    },
  );

  testSql(
    { type: 'INTEGER', allowNull: false },
    {
      default: 'INTEGER NOT NULL',
      db2: 'DATA TYPE INTEGER',
      ibmi: 'INTEGER',
    },
    { context: 'changeColumn' },
  );

  testSql(
    { type: 'INTEGER', allowNull: true },
    {
      default: 'INTEGER',
      'mariadb mssql mysql oracle': 'INTEGER NULL',
      db2: 'DATA TYPE INTEGER',
    },
    { context: 'changeColumn' },
  );

  testSql(
    { type: 'INTEGER', autoIncrement: true },
    {
      default: 'INTEGER auto_increment',
      postgres: 'INTEGER SERIAL',
      mssql: 'INTEGER NULL IDENTITY(1,1)',
      sqlite3: 'INTEGER',
      snowflake: 'INTEGER AUTOINCREMENT',
      db2: 'INTEGER GENERATED BY DEFAULT AS IDENTITY(START WITH 1, INCREMENT BY 1)',
      ibmi: 'INTEGER GENERATED BY DEFAULT AS IDENTITY (START WITH 1, INCREMENT BY 1)',
      oracle: ' NUMBER(*,0) GENERATED BY DEFAULT ON NULL AS IDENTITY',
    },
  );

  testSql(
    { type: 'INTEGER', autoIncrement: true, primaryKey: true },
    {
      default: 'INTEGER auto_increment PRIMARY KEY',
      postgres: 'INTEGER SERIAL PRIMARY KEY',
      mssql: 'INTEGER IDENTITY(1,1) PRIMARY KEY',
      sqlite3: 'INTEGER PRIMARY KEY AUTOINCREMENT',
      snowflake: 'INTEGER AUTOINCREMENT PRIMARY KEY',
      db2: 'INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY(START WITH 1, INCREMENT BY 1) PRIMARY KEY',
      ibmi: 'INTEGER GENERATED BY DEFAULT AS IDENTITY (START WITH 1, INCREMENT BY 1) PRIMARY KEY',
      oracle: ' NUMBER(*,0) GENERATED BY DEFAULT ON NULL AS IDENTITY PRIMARY KEY',
    },
  );

  testSql(
    { type: 'INTEGER', autoIncrement: true, initialAutoIncrement: 5 },
    {
      default: 'INTEGER auto_increment',
      postgres: 'INTEGER SERIAL',
      mssql: 'INTEGER NULL IDENTITY(1,1)',
      sqlite3: 'INTEGER',
      snowflake: 'INTEGER AUTOINCREMENT',
      db2: 'INTEGER GENERATED BY DEFAULT AS IDENTITY(START WITH 5, INCREMENT BY 1)',
      ibmi: 'INTEGER GENERATED BY DEFAULT AS IDENTITY (START WITH 1, INCREMENT BY 1)',
      oracle: ' NUMBER(*,0) GENERATED BY DEFAULT ON NULL AS IDENTITY',
    },
  );

  testSql(
    { type: 'INTEGER', autoIncrement: true, autoIncrementIdentity: true, primaryKey: true },
    {
      default: 'INTEGER auto_increment PRIMARY KEY',
      postgres: 'INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY',
      mssql: 'INTEGER IDENTITY(1,1) PRIMARY KEY',
      sqlite3: 'INTEGER PRIMARY KEY AUTOINCREMENT',
      snowflake: 'INTEGER AUTOINCREMENT PRIMARY KEY',
      db2: 'INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY(START WITH 1, INCREMENT BY 1) PRIMARY KEY',
      ibmi: 'INTEGER GENERATED BY DEFAULT AS IDENTITY (START WITH 1, INCREMENT BY 1) PRIMARY KEY',
      oracle: ' NUMBER(*,0) GENERATED BY DEFAULT ON NULL AS IDENTITY PRIMARY KEY',
    },
  );

  testSql(
    { type: 'INTEGER', primaryKey: true },
    {
      default: 'INTEGER PRIMARY KEY',
      db2: 'INTEGER NOT NULL PRIMARY KEY',
    },
  );

  testSql(
    { type: 'INTEGER', defaultValue: 0 },
    {
      default: 'INTEGER DEFAULT 0',
    },
  );

  testSql(
    { type: 'INTEGER', allowNull: false, defaultValue: 1 },
    {
      default: 'INTEGER NOT NULL DEFAULT 1',
      oracle: 'INTEGER DEFAULT 1 NOT NULL',
    },
  );

  testSql(
    { type: 'INTEGER', defaultValue: undefined },
    {
      default: 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
    },
  );

  testSql(
    { type: 'INTEGER', defaultValue: null },
    {
      default: 'INTEGER DEFAULT NULL',
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.STRING), defaultValue: 'abc' },
    {
      default: "VARCHAR(255) DEFAULT 'abc'",
      mssql: "NVARCHAR(255) DEFAULT N'abc'",
      sqlite3: "TEXT DEFAULT 'abc'",
      oracle: "NVARCHAR2(255) DEFAULT 'abc'",
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.BOOLEAN), defaultValue: true },
    {
      default: 'BOOLEAN DEFAULT true',
      'mariadb mysql': 'TINYINT(1) DEFAULT true',
      mssql: 'BIT DEFAULT 1',
      sqlite3: 'INTEGER DEFAULT 1',
      ibmi: 'SMALLINT DEFAULT 1',
      oracle: new Error('quoteIdentifier received a non-string identifier: undefined'),
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.BOOLEAN), defaultValue: false },
    {
      default: 'BOOLEAN DEFAULT false',
      'mariadb mysql': 'TINYINT(1) DEFAULT false',
      mssql: 'BIT DEFAULT 0',
      sqlite3: 'INTEGER DEFAULT 0',
      ibmi: 'SMALLINT DEFAULT 0',
      oracle: new Error('quoteIdentifier received a non-string identifier: undefined'),
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.DATE), defaultValue: fn('NOW') },
    {
      default: 'TIMESTAMP DEFAULT NOW()',
      'mariadb mysql': 'DATETIME DEFAULT (NOW())',
      postgres: 'TIMESTAMP WITH TIME ZONE DEFAULT NOW()',
      mssql: 'DATETIMEOFFSET DEFAULT NOW()',
      sqlite3: 'TEXT DEFAULT NOW()',
      oracle: 'TIMESTAMP WITH LOCAL TIME ZONE DEFAULT NOW()',
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.DATE), defaultValue: literal('NOW()') },
    {
      default: 'TIMESTAMP DEFAULT NOW()',
      'mariadb mysql': 'DATETIME DEFAULT (NOW())',
      postgres: 'TIMESTAMP WITH TIME ZONE DEFAULT NOW()',
      mssql: 'DATETIMEOFFSET DEFAULT NOW()',
      sqlite3: 'TEXT DEFAULT NOW()',
      oracle: 'TIMESTAMP WITH LOCAL TIME ZONE DEFAULT NOW()',
    },
  );

  testSql(
    { type: 'TEXT', defaultValue: 'abc' },
    {
      default: "TEXT DEFAULT 'abc'",
      mysql: "TEXT DEFAULT ('abc')",
      mssql: "TEXT DEFAULT N'abc'",
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.TEXT), defaultValue: 'abc' },
    {
      default: "TEXT DEFAULT 'abc'",
      'db2 ibmi': "CLOB(2147483647) DEFAULT 'abc'",
      mysql: "TEXT DEFAULT ('abc')",
      mssql: "NVARCHAR(MAX) DEFAULT N'abc'",
      oracle: "CLOB DEFAULT 'abc'",
    },
  );

  testSql(
    { type: 'BLOB', defaultValue: [] },
    {
      default: new Error('Could not guess type of value [] because it is an empty array'),
      snowflake: 'BLOB',
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.BLOB), defaultValue: Buffer.from('abc') },
    {
      default: "BLOB DEFAULT X'616263'",
      mysql: "BLOB DEFAULT (X'616263')",
      postgres: "BYTEA DEFAULT '\\x616263'",
      mssql: 'VARBINARY(MAX) DEFAULT 0x616263',
      snowflake: 'BLOB',
      db2: "BLOB(1M) DEFAULT BLOB('abc')",
      ibmi: "BLOB(1M) DEFAULT BLOB(X'616263')",
      oracle: "BLOB DEFAULT '616263'",
    },
  );

  testSql(
    { type: 'GEOMETRY', defaultValue: [] },
    {
      default: new Error('Could not guess type of value [] because it is an empty array'),
    },
  );

  testSql(
    { type: 'JSON', defaultValue: [] },
    {
      default: new Error('Could not guess type of value [] because it is an empty array'),
    },
  );

  testSql(
    { type: 'INTEGER', unique: true },
    {
      default: 'INTEGER UNIQUE',
      'mssql oracle': 'INTEGER NULL UNIQUE',
    },
  );

  testSql(
    {
      type: sequelize.normalizeDataType(DataTypes.ENUM('value1', 'value2')),
      field: 'foo',
      unique: true,
    },
    {
      default: "ENUM('value1', 'value2') UNIQUE",
      'db2 ibmi': `VARCHAR(255) CHECK ("foo" IN('value1', 'value2')) UNIQUE`,
      mssql: "NVARCHAR(255) NULL CHECK ([foo] IN(N'value1', N'value2')) UNIQUE",
      sqlite3: 'TEXT UNIQUE',
      snowflake: 'VARCHAR(255) UNIQUE',
      oracle: `VARCHAR2(512) NULL CHECK ("foo" IN('value1', 'value2')) UNIQUE`,
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.BOOLEAN), field: 'foo', unique: true },
    {
      default: 'BOOLEAN UNIQUE',
      'mariadb mysql': 'TINYINT(1) UNIQUE',
      mssql: 'BIT NULL UNIQUE',
      sqlite3: 'INTEGER UNIQUE',
      ibmi: 'SMALLINT UNIQUE',
      oracle: `CHAR(1) NULL CHECK ("foo" IN('1', '0')) UNIQUE`,
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.TEXT), field: 'foo', unique: true },
    {
      default: 'TEXT UNIQUE',
      mysql: new Error(
        'Column "foo" cannot be unique: mysql does not support unique constraints on TEXT columns.',
      ),
      mssql: new Error(
        'Column "foo" cannot be unique: mssql does not support unique constraints on NVARCHAR(MAX) columns.',
      ),
      db2: new Error(
        'Column "foo" cannot be unique: db2 does not support unique constraints on CLOB(2147483647) columns.',
      ),
      ibmi: new Error(
        'Column "foo" cannot be unique: ibmi does not support unique constraints on CLOB(2147483647) columns.',
      ),
      oracle: new Error(
        'Column "foo" cannot be unique: oracle does not support unique constraints on CLOB columns.',
      ),
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.TEXT('tiny')), field: 'foo', unique: true },
    {
      default: 'TEXT UNIQUE',
      mariadb: 'TINYTEXT UNIQUE',
      mysql: new Error(
        'Column "foo" cannot be unique: mysql does not support unique constraints on TINYTEXT columns.',
      ),
      mssql: 'NVARCHAR(256) NULL UNIQUE',
      'db2 ibmi': 'VARCHAR(256) UNIQUE',
      oracle: new Error(
        'Column "foo" cannot be unique: oracle does not support unique constraints on CLOB columns.',
      ),
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.BLOB), field: 'foo', unique: true },
    {
      default: 'BLOB UNIQUE',
      postgres: 'BYTEA UNIQUE',
      mysql: new Error(
        'Column "foo" cannot be unique: mysql does not support unique constraints on BLOB columns.',
      ),
      mssql: new Error(
        'Column "foo" cannot be unique: mssql does not support unique constraints on VARBINARY(MAX) columns.',
      ),
      db2: new Error(
        'Column "foo" cannot be unique: db2 does not support unique constraints on BLOB(1M) columns.',
      ),
      ibmi: new Error(
        'Column "foo" cannot be unique: ibmi does not support unique constraints on BLOB(1M) columns.',
      ),
      oracle: new Error(
        'Column "foo" cannot be unique: oracle does not support unique constraints on BLOB columns.',
      ),
    },
  );

  testSql(
    { type: 'XML', field: 'foo', unique: true },
    {
      default: 'XML UNIQUE',
      oracle: 'XML NULL UNIQUE',
      postgres: new Error(
        'Column "foo" cannot be unique: postgres does not support unique constraints on XML columns.',
      ),
      mssql: new Error(
        'Column "foo" cannot be unique: mssql does not support unique constraints on XML columns.',
      ),
      db2: new Error(
        'Column "foo" cannot be unique: db2 does not support unique constraints on XML columns.',
      ),
    },
  );

  testSql(
    { type: 'LONG VARCHAR', field: 'foo', unique: true },
    {
      default: 'LONG VARCHAR UNIQUE',
      'mssql oracle': 'LONG VARCHAR NULL UNIQUE',
      db2: new Error(
        'Column "foo" cannot be unique: db2 does not support unique constraints on LONG VARCHAR columns.',
      ),
    },
  );

  testSql(
    { type: 'POINT', field: 'foo', unique: true },
    {
      default: 'POINT UNIQUE',
      'mssql oracle': 'POINT NULL UNIQUE',
      postgres: new Error(
        'Column "foo" cannot be unique: postgres does not support unique constraints on POINT columns.',
      ),
      mysql: new Error(
        'Column "foo" cannot be unique: mysql does not support unique constraints on POINT columns.',
      ),
    },
  );

  if (sequelize.dialect.supports.dataTypes.GEOMETRY) {
    testSql(
      { type: sequelize.normalizeDataType(DataTypes.GEOMETRY), field: 'foo', unique: true },
      {
        'mariadb postgres': 'GEOMETRY UNIQUE',
        mysql: new Error(
          'Column "foo" cannot be unique: mysql does not support unique constraints on GEOMETRY columns.',
        ),
      },
    );
  }

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.TEXT), unique: true },
    {
      default: 'TEXT UNIQUE',
      mysql: new Error(
        'The column cannot be unique: mysql does not support unique constraints on TEXT columns.',
      ),
      mssql: new Error(
        'The column cannot be unique: mssql does not support unique constraints on NVARCHAR(MAX) columns.',
      ),
      db2: new Error(
        'The column cannot be unique: db2 does not support unique constraints on CLOB(2147483647) columns.',
      ),
      ibmi: new Error(
        'The column cannot be unique: ibmi does not support unique constraints on CLOB(2147483647) columns.',
      ),
      oracle: new Error(
        'The column cannot be unique: oracle does not support unique constraints on CLOB columns.',
      ),
    },
  );

  if (sequelize.dialect.supports.dataTypes.ARRAY && sequelize.dialect.supports.dataTypes.JSON) {
    testSql(
      {
        type: sequelize.normalizeDataType(DataTypes.ARRAY(DataTypes.JSON)),
        field: 'foo',
        unique: true,
      },
      {
        postgres: new Error(
          'Column "foo" cannot be unique: postgres does not support unique constraints on JSON[] columns.',
        ),
      },
    );
  }

  if (sequelize.dialect.supports.dataTypes.JSON) {
    testSql(
      { type: sequelize.normalizeDataType(DataTypes.JSON), field: 'foo', unique: true },
      {
        mariadb: 'JSON UNIQUE',
        sqlite3: 'TEXT UNIQUE',
        postgres: new Error(
          'Column "foo" cannot be unique: postgres does not support unique constraints on JSON columns.',
        ),
        mysql: new Error(
          'Column "foo" cannot be unique: mysql does not support unique constraints on JSON columns.',
        ),
        mssql: new Error(
          'Column "foo" cannot be unique: mssql does not support unique constraints on NVARCHAR(MAX) columns.',
        ),
        oracle: new Error(
          'Column "foo" cannot be unique: oracle does not support unique constraints on BLOB columns.',
        ),
      },
    );
  }

  testSql(
    { type: 'INTEGER', primaryKey: true, unique: true },
    {
      default: 'INTEGER UNIQUE PRIMARY KEY',
      db2: 'INTEGER NOT NULL UNIQUE PRIMARY KEY',
      'ibmi oracle': 'INTEGER PRIMARY KEY',
    },
  );

  testSql(
    { type: 'INTEGER', unique: 'my_constraint' },
    {
      default: 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
    },
  );

  testSql(
    { type: 'INTEGER', after: 'Bar' },
    {
      default: 'INTEGER',
      'mariadb mysql': 'INTEGER AFTER `Bar`',
      'mssql oracle': 'INTEGER NULL',
      'snowflake ibmi': 'INTEGER AFTER "Bar"',
    },
  );

  // TODO: postgres, db2 and mssql do not escape the comment.
  testSql(
    { type: 'INTEGER', comment: 'Test' },
    {
      default: "INTEGER COMMENT 'Test'",
      'postgres db2': 'INTEGER COMMENT Test',
      'sqlite3 ibmi': 'INTEGER',
      mssql: 'INTEGER NULL COMMENT Test',
      oracle: 'INTEGER NULL',
    },
  );

  testSql(
    { type: 'INTEGER', comment: "Fo'o" },
    {
      default: "INTEGER COMMENT 'Fo\\'o'",
      'postgres db2': "INTEGER COMMENT Fo'o",
      'sqlite3 ibmi': 'INTEGER',
      mssql: "INTEGER NULL COMMENT Fo'o",
      snowflake: "INTEGER COMMENT 'Fo''o'",
      oracle: 'INTEGER NULL',
    },
  );

  testSql(
    { type: 'INTEGER', comment: 'Test' },
    {
      default: "INTEGER COMMENT 'Test'",
      'postgres db2': 'INTEGER COMMENT Test',
      'sqlite3 ibmi': 'INTEGER',
      mssql: 'INTEGER NULL COMMENT Test',
      oracle: 'INTEGER NULL',
    },
    { context: 'createTable' },
  );

  testSql(
    { type: 'INTEGER', field: 'column', comment: 'Test' },
    {
      default: "INTEGER COMMENT 'Test'",
      'sqlite3 ibmi': 'INTEGER',
      postgres: `INTEGER; COMMENT ON COLUMN "foo"."bar"."column" IS 'Test'`,
      mssql: 'INTEGER NULL COMMENT Test',
      db2: 'INTEGER COMMENT Test',
      oracle: 'INTEGER NULL',
    },
    { context: 'addColumn', tableOrModel: { tableName: 'bar', schema: 'foo' } },
  );

  testSql(
    { type: 'INTEGER', comment: 'Test' },
    {
      default: "INTEGER COMMENT 'Test'",
      'sqlite3 ibmi': 'INTEGER',
      postgres: new Error('quoteIdentifier received a non-string identifier: undefined'),
      mssql: 'INTEGER NULL COMMENT Test',
      db2: 'DATA TYPE INTEGER COMMENT Test',
      oracle: 'INTEGER NULL',
    },
    { context: 'changeColumn', tableOrModel: { tableName: 'bar', schema: 'foo' } },
  );

  testSql(
    { type: 'INTEGER', comment: 'Test' },
    {
      default: "INTEGER COMMENT 'Test'",
      'sqlite3 ibmi': 'INTEGER',
      postgres: new Error('quoteIdentifier received a non-string identifier: undefined'),
      mssql: 'INTEGER NULL COMMENT Test',
      db2: 'INTEGER COMMENT Test',
      oracle: 'INTEGER NULL',
    },
    { context: 'addColumn', tableOrModel: 'bar' },
  );

  testSql(
    { type: 'INTEGER', references: { table: 'Bar' } },
    {
      default: 'INTEGER REFERENCES "Bar" ("id")',
      'mariadb mysql sqlite3': 'INTEGER REFERENCES `Bar` (`id`)',
      mssql: 'INTEGER NULL REFERENCES [Bar] ([id])',
      oracle: 'INTEGER NULL REFERENCES "Bar" ("id")',
    },
  );

  testSql(
    { type: 'INTEGER', references: { table: 'Bar', key: 'pk' } },
    {
      default: 'INTEGER REFERENCES "Bar" ("pk")',
      'mariadb mysql sqlite3': 'INTEGER REFERENCES `Bar` (`pk`)',
      mssql: 'INTEGER NULL REFERENCES [Bar] ([pk])',
      oracle: 'INTEGER NULL REFERENCES "Bar" ("pk")',
    },
  );

  testSql(
    { type: 'INTEGER', references: { table: 'Bar' }, onDelete: 'CASCADE' },
    {
      default: 'INTEGER REFERENCES "Bar" ("id") ON DELETE CASCADE',
      'mariadb mysql sqlite3': 'INTEGER REFERENCES `Bar` (`id`) ON DELETE CASCADE',
      mssql: 'INTEGER NULL REFERENCES [Bar] ([id]) ON DELETE CASCADE',
      oracle: 'INTEGER NULL REFERENCES "Bar" ("id") ON DELETE CASCADE',
    },
  );

  testSql(
    { type: 'INTEGER', references: { table: 'Bar' }, onUpdate: 'RESTRICT' },
    {
      default: 'INTEGER REFERENCES "Bar" ("id") ON UPDATE RESTRICT',
      'mariadb mysql sqlite3': 'INTEGER REFERENCES `Bar` (`id`) ON UPDATE RESTRICT',
      mssql: 'INTEGER NULL REFERENCES [Bar] ([id]) ON UPDATE RESTRICT',
      oracle: 'INTEGER NULL REFERENCES "Bar" ("id")',
    },
  );

  testSql(
    { type: 'INTEGER', references: { table: 'Bar' }, onDelete: 'CASCADE', onUpdate: 'RESTRICT' },
    {
      default: 'INTEGER REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE RESTRICT',
      'mariadb mysql sqlite3':
        'INTEGER REFERENCES `Bar` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT',
      mssql: 'INTEGER NULL REFERENCES [Bar] ([id]) ON DELETE CASCADE ON UPDATE RESTRICT',
      oracle: 'INTEGER NULL REFERENCES "Bar" ("id") ON DELETE CASCADE',
    },
  );

  testSql(
    { type: 'INTEGER', references: { table: 'Bar', deferrable: Deferrable.INITIALLY_IMMEDIATE } },
    {
      default: 'INTEGER REFERENCES `Bar` (`id`)',
      'snowflake db2 ibmi': 'INTEGER REFERENCES "Bar" ("id")',
      postgres: 'INTEGER REFERENCES "Bar" ("id") DEFERRABLE INITIALLY IMMEDIATE',
      mssql: 'INTEGER NULL REFERENCES [Bar] ([id])',
      oracle: 'INTEGER NULL REFERENCES "Bar" ("id")',
    },
  );

  testSql(
    { type: 'INTEGER', references: { table: { tableName: 'Bar', schema: 'myschema' } } },
    {
      default: 'INTEGER REFERENCES "myschema"."Bar" ("id")',
      'mariadb mysql': 'INTEGER REFERENCES `myschema`.`Bar` (`id`)',
      mssql: 'INTEGER NULL REFERENCES [myschema].[Bar] ([id])',
      sqlite3: 'INTEGER REFERENCES `myschema.Bar` (`id`)',
      oracle: 'INTEGER NULL REFERENCES "myschema"."Bar" ("id")',
    },
  );

  testSql(
    { type: 'INTEGER', references: { table: 'Bar' } },
    {
      default: 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
    },
    { withoutForeignKeyConstraints: true },
  );

  testSql(
    { type: 'INTEGER', field: 'myColumn', references: { table: 'Bar' } },
    {
      default:
        'INTEGER, ADD CONSTRAINT `myTable_myColumn_foreign_idx` FOREIGN KEY (`myColumn`) REFERENCES `Bar` (`id`)',
      postgres: 'INTEGER REFERENCES "Bar" ("id")',
      mssql: 'INTEGER NULL REFERENCES [Bar] ([id])',
      sqlite3: 'INTEGER REFERENCES `Bar` (`id`)',
      snowflake:
        'INTEGER, ADD CONSTRAINT "myTable_myColumn_foreign_idx" FOREIGN KEY ("myColumn") REFERENCES "Bar" ("id")',
      db2: 'INTEGER ADD CONSTRAINT "myTable_myColumn_fidx" FOREIGN KEY ("myColumn") REFERENCES "Bar" ("id")',
      ibmi: 'INTEGER ADD CONSTRAINT "myTable_myColumn_foreign_idx" FOREIGN KEY ("myColumn") REFERENCES "Bar" ("id")',
      oracle: 'INTEGER NULL REFERENCES "Bar" ("id")',
    },
    { context: 'addColumn', tableOrModel: 'myTable' },
  );

  testSql(
    { type: 'INTEGER', field: 'myColumn', references: { table: 'Bar' } },
    {
      default:
        'INTEGER, ADD CONSTRAINT `myTable_myColumn_foreign_idx` FOREIGN KEY (`myColumn`) REFERENCES `Bar` (`id`)',
      postgres: 'INTEGER REFERENCES "mySchema"."Bar" ("id")',
      mssql: 'INTEGER NULL REFERENCES [Bar] ([id])',
      sqlite3: 'INTEGER REFERENCES `Bar` (`id`)',
      snowflake:
        'INTEGER, ADD CONSTRAINT "myTable_myColumn_foreign_idx" FOREIGN KEY ("myColumn") REFERENCES "Bar" ("id")',
      db2: 'INTEGER ADD CONSTRAINT "myTable_myColumn_fidx" FOREIGN KEY ("myColumn") REFERENCES "Bar" ("id")',
      ibmi: 'INTEGER ADD CONSTRAINT "myTable_myColumn_foreign_idx" FOREIGN KEY ("myColumn") REFERENCES "Bar" ("id")',
      oracle: 'INTEGER NULL REFERENCES "Bar" ("id")',
    },
    { context: 'addColumn', tableOrModel: { tableName: 'myTable', schema: 'mySchema' } },
  );

  testSql(
    {
      type: 'INTEGER',
      allowNull: false,
      autoIncrement: true,
      defaultValue: 1,
      references: { table: 'Bar' },
      onDelete: 'CASCADE',
      onUpdate: 'RESTRICT',
    },
    {
      default:
        'INTEGER NOT NULL auto_increment DEFAULT 1 REFERENCES `Bar` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT',
      postgres:
        'INTEGER NOT NULL SERIAL DEFAULT 1 REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE RESTRICT',
      mssql:
        'INTEGER NOT NULL IDENTITY(1,1) DEFAULT 1 REFERENCES [Bar] ([id]) ON DELETE CASCADE ON UPDATE RESTRICT',
      sqlite3:
        'INTEGER NOT NULL DEFAULT 1 REFERENCES `Bar` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT',
      snowflake:
        'INTEGER NOT NULL AUTOINCREMENT DEFAULT 1 REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE RESTRICT',
      db2: 'INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY(START WITH 1, INCREMENT BY 1) DEFAULT 1 REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE RESTRICT',
      ibmi: 'INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY (START WITH 1, INCREMENT BY 1) DEFAULT 1 REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE RESTRICT',
      oracle:
        ' NUMBER(*,0) GENERATED BY DEFAULT ON NULL AS IDENTITY REFERENCES "Bar" ("id") ON DELETE CASCADE',
    },
  );

  testSql(
    { type: 'INTEGER' },
    {
      default: 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
    },
    {},
  );

  testSql(
    { type: 'INTEGER' },
    {
      default: 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
    },
    { context: 'createTable' },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.BOOLEAN), field: 'foo' },
    {
      default: 'BOOLEAN',
      'mariadb mysql': 'TINYINT(1)',
      mssql: 'BIT NULL',
      sqlite3: 'INTEGER',
      ibmi: 'SMALLINT',
      oracle: `CHAR(1) NULL CHECK ("foo" IN('1', '0'))`,
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.INTEGER.UNSIGNED), field: 'foo' },
    {
      default: 'BIGINT',
      'mariadb mysql': 'INTEGER UNSIGNED',
      'sqlite3 snowflake': 'INTEGER',
      mssql: 'BIGINT NULL',
      oracle: 'INTEGER NULL CHECK("foo" >= 0)',
    },
  );

  testSql(
    { type: 'INTEGER', first: true },
    {
      default: 'INTEGER FIRST',
      'postgres sqlite3 db2': 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
    },
  );

  testSql(
    { type: sequelize.normalizeDataType(DataTypes.ENUM('a', 'b')), field: 'foo' },
    {
      default: "ENUM('a', 'b')",
      'db2 ibmi': `VARCHAR(255) CHECK ("foo" IN('a', 'b'))`,
      mssql: "NVARCHAR(255) NULL CHECK ([foo] IN(N'a', N'b'))",
      sqlite3: 'TEXT',
      snowflake: 'VARCHAR(255)',
      oracle: `VARCHAR2(512) NULL CHECK ("foo" IN('a', 'b'))`,
    },
  );

  testSql(
    { type: 'INTEGER' },
    {
      default: 'INTEGER',
      'mssql oracle': 'INTEGER NULL',
      db2: 'DATA TYPE INTEGER',
    },
    { context: 'changeColumn' },
  );

  testSql(
    { type: 'INTEGER', unique: true },
    {
      default: 'INTEGER UNIQUE',
      'mssql oracle': 'INTEGER NULL',
      db2: 'DATA TYPE INTEGER',
    },
    { context: 'changeColumn' },
  );

  testSql(
    { type: 'INTEGER', allowNull: true, comment: 'Test' },
    {
      default: "INTEGER COMMENT 'Test'",
      'mariadb mysql': "INTEGER NULL COMMENT 'Test'",
      'sqlite3 ibmi': 'INTEGER',
      postgres: new Error('quoteIdentifier received a non-string identifier: undefined'),
      mssql: 'INTEGER NULL COMMENT Test',
      db2: 'DATA TYPE INTEGER COMMENT Test',
      oracle: 'INTEGER NULL',
    },
    { context: 'changeColumn' },
  );

  if (dialectSupports.dataTypes.JSON) {
    testSql(
      { type: sequelize.normalizeDataType(DataTypes.JSON), field: 'foo' },
      {
        default: 'JSON',
        mssql: 'NVARCHAR(MAX) NULL',
        sqlite3: 'TEXT',
        oracle: 'BLOB NULL CHECK ("foo" IS JSON)',
      },
    );

    testSql(
      {
        type: sequelize.normalizeDataType(DataTypes.JSON),
        field: 'foo',
        allowNull: false,
        defaultValue: {},
      },
      {
        default: "JSON NOT NULL DEFAULT '{}'",
        mysql: "JSON NOT NULL DEFAULT (CAST('{}' AS JSON))",
        mariadb: "JSON NOT NULL DEFAULT '{}'",
        mssql: "NVARCHAR(MAX) NOT NULL DEFAULT N'{}'",
        sqlite3: "TEXT NOT NULL DEFAULT '{}'",
        oracle: 'BLOB NOT NULL CHECK ("foo" IS JSON)',
      },
    );
  }

  testSql(
    {
      type: sequelize.normalizeDataType(DataTypes.ENUM('a', 'b')),
      field: 'foo',
      allowNull: false,
      defaultValue: 'a',
      primaryKey: true,
      references: { table: 'bar', key: 'id' },
    },
    {
      postgres: `ENUM('a', 'b') NOT NULL DEFAULT 'a' PRIMARY KEY REFERENCES "bar" ("id")`,
      'mariadb mysql': "ENUM('a', 'b') NOT NULL DEFAULT 'a' PRIMARY KEY REFERENCES `bar` (`id`)",
      sqlite3: "TEXT NOT NULL DEFAULT 'a' PRIMARY KEY REFERENCES `bar` (`id`)",
      snowflake: `VARCHAR(255) NOT NULL DEFAULT 'a' PRIMARY KEY REFERENCES "bar" ("id")`,
      'db2 ibmi': `VARCHAR(255) CHECK ("foo" IN('a', 'b')) NOT NULL DEFAULT 'a' PRIMARY KEY REFERENCES "bar" ("id")`,
      mssql: `NVARCHAR(255) NOT NULL DEFAULT N'a' CHECK ([foo] IN(N'a', N'b')) PRIMARY KEY REFERENCES [bar] ([id])`,
      oracle: `VARCHAR2(512) DEFAULT 'a' NOT NULL CHECK ("foo" IN('a', 'b')) PRIMARY KEY REFERENCES "bar" ("id")`,
    },
  );

  testSql(
    {
      type: sequelize.normalizeDataType(DataTypes.BOOLEAN),
      field: 'foo',
      allowNull: false,
      defaultValue: false,
    },
    {
      default: 'BOOLEAN NOT NULL DEFAULT false',
      'mariadb mysql': 'TINYINT(1) NOT NULL DEFAULT false',
      mssql: 'BIT NOT NULL DEFAULT 0',
      sqlite3: 'INTEGER NOT NULL DEFAULT 0',
      ibmi: 'SMALLINT NOT NULL DEFAULT 0',
      oracle: `CHAR(1) DEFAULT 0 NOT NULL CHECK ("foo" IN('1', '0'))`,
    },
  );

  if (dialectSupports.dataTypes.ARRAY) {
    testSql(
      {
        type: sequelize.normalizeDataType(DataTypes.ARRAY(DataTypes.ENUM('value1', 'value2'))),
        field: 'foo',
      },
      {
        postgres: "ENUM('value1', 'value2')[]",
      },
    );
  }

  it('does not modify the attribute it is given', () => {
    const Foo = sequelize.define('Foo', {}, { tableName: 'foo' });
    const attribute = {
      type: 'INTEGER',
      field: 'fooId',
      Model: Foo,
      references: { table: 'foo', key: 'id' },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    };

    sequelize.dialect.queryGenerator.attributeToSql(attribute, {
      context: 'createTable',
      tableOrModel: 'foo',
    });

    expect(attribute).to.include({ onDelete: 'CASCADE', onUpdate: 'CASCADE' });
  });

  it('generates the same SQL each time it is given the same data type', () => {
    const queryGenerator = sequelize.dialect.queryGenerator;
    const attribute = {
      type: sequelize.normalizeDataType(DataTypes.INTEGER.UNSIGNED),
      field: 'foo',
    };

    const first = queryGenerator.attributeToSql(attribute);

    expect(queryGenerator.attributeToSql(attribute)).to.equal(first);
  });

  describe('generatedAs', () => {
    const unsupported = new Error('dialect does not support generated columns');

    testSql(
      { type: 'INTEGER', generatedAs: literal('a + b') },
      {
        default: 'INTEGER GENERATED ALWAYS AS (a + b) STORED',
        mssql: 'AS CAST(a + b AS INTEGER) PERSISTED',
        db2: 'INTEGER GENERATED ALWAYS AS (a + b)',
        // oracle only has virtual columns, so they are the default
        oracle: 'INTEGER GENERATED ALWAYS AS (a + b) VIRTUAL NULL',
        'ibmi snowflake': unsupported,
      },
    );

    testSql(
      { type: 'INTEGER', field: 'foo', allowNull: false, generatedAs: literal('a + b') },
      {
        default: 'INTEGER GENERATED ALWAYS AS (a + b) STORED NOT NULL',
        // MariaDB does not accept NOT NULL on generated columns
        mariadb: 'INTEGER GENERATED ALWAYS AS (a + b) STORED CHECK (`foo` IS NOT NULL)',
        mssql: 'AS CAST(a + b AS INTEGER) PERSISTED NOT NULL',
        db2: 'INTEGER GENERATED ALWAYS AS (a + b) NOT NULL',
        oracle: 'INTEGER GENERATED ALWAYS AS (a + b) VIRTUAL NOT NULL',
        'ibmi snowflake': unsupported,
      },
    );

    testSql(
      { type: 'INTEGER', allowNull: true, generatedAs: literal('a + b') },
      {
        default: 'INTEGER GENERATED ALWAYS AS (a + b) STORED',
        mysql: 'INTEGER GENERATED ALWAYS AS (a + b) STORED NULL',
        mssql: 'AS CAST(a + b AS INTEGER) PERSISTED',
        db2: 'INTEGER GENERATED ALWAYS AS (a + b)',
        oracle: 'INTEGER GENERATED ALWAYS AS (a + b) VIRTUAL NULL',
        'ibmi snowflake': unsupported,
      },
    );

    testSql(
      { type: 'INTEGER', generatedAs: { expression: literal('a + b'), stored: false } },
      {
        default: 'INTEGER GENERATED ALWAYS AS (a + b) VIRTUAL',
        mssql: 'AS CAST(a + b AS INTEGER)',
        oracle: 'INTEGER GENERATED ALWAYS AS (a + b) VIRTUAL NULL',
        db2: new Error('The db2 dialect does not support virtual generated columns.'),
        'ibmi snowflake': unsupported,
      },
    );

    testSql(
      { type: 'INTEGER', generatedAs: { expression: literal('a + b'), stored: true } },
      {
        default: 'INTEGER GENERATED ALWAYS AS (a + b) STORED',
        mssql: 'AS CAST(a + b AS INTEGER) PERSISTED',
        db2: 'INTEGER GENERATED ALWAYS AS (a + b)',
        oracle: new Error('The oracle dialect does not support stored generated columns.'),
        'ibmi snowflake': unsupported,
      },
    );

    testSql(
      {
        type: 'INTEGER',
        primaryKey: true,
        generatedAs: { expression: literal('a + b'), stored: false },
      },
      {
        default: 'INTEGER GENERATED ALWAYS AS (a + b) VIRTUAL PRIMARY KEY',
        mssql: new Error(
          'The mssql dialect does not support virtual generated primary keys, SQL Server requires a computed primary key to be persisted.',
        ),
        oracle: 'INTEGER GENERATED ALWAYS AS (a + b) VIRTUAL PRIMARY KEY',
        db2: new Error('The db2 dialect does not support virtual generated columns.'),
        'ibmi snowflake': unsupported,
      },
    );

    testSql(
      {
        type: sequelize.normalizeDataType(DataTypes.ENUM('a', 'b')),
        field: 'foo',
        generatedAs: literal('bar'),
      },
      {
        'mariadb mysql postgres': "ENUM('a', 'b') GENERATED ALWAYS AS (bar) STORED",
        sqlite3: 'TEXT GENERATED ALWAYS AS (bar) STORED',
        mssql: `AS CAST(bar AS NVARCHAR(255)) PERSISTED CHECK ([foo] IN(N'a', N'b'))`,
        db2: `VARCHAR(255) CHECK ("foo" IN('a', 'b')) GENERATED ALWAYS AS (bar)`,
        oracle: `VARCHAR2(512) GENERATED ALWAYS AS (bar) VIRTUAL NULL CHECK ("foo" IN('a', 'b'))`,
        'ibmi snowflake': unsupported,
      },
    );

    testSql(
      { type: 'INTEGER', primaryKey: true, generatedAs: literal('a + b') },
      {
        default: 'INTEGER GENERATED ALWAYS AS (a + b) STORED PRIMARY KEY',
        mssql: 'AS CAST(a + b AS INTEGER) PERSISTED PRIMARY KEY',
        db2: 'INTEGER GENERATED ALWAYS AS (a + b) NOT NULL PRIMARY KEY',
        oracle: 'INTEGER GENERATED ALWAYS AS (a + b) VIRTUAL PRIMARY KEY',
        'ibmi snowflake': unsupported,
      },
    );

    testSql(
      // @ts-expect-error -- plain strings are rejected, they would be escaped as a string value
      { type: 'INTEGER', generatedAs: 'a + b' },
      {
        default: new TypeError('The "generatedAs" option must be an SQL expression'),
      },
    );

    testSql(
      { type: 'INTEGER', generatedAs: { expression: literal('a + b'), dependsOn: ['links'] } },
      {
        // a plain column, maintained by triggers
        postgres: 'INTEGER',
        default: new Error('dialect does not support generated columns that use "dependsOn"'),
      },
    );

    testSql(
      {
        type: 'INTEGER',
        generatedAs: { expression: literal('a + b'), dependsOn: ['links'], stored: false },
      },
      {
        postgres: new Error('Generated columns that use "dependsOn" are always stored.'),
        default: new Error('dialect does not support generated columns that use "dependsOn"'),
      },
    );

    testSql(
      { type: 'INTEGER', generatedAs: literal(`length('PRIMARY KEY')`) },
      {
        default: new Error('cannot contain the text "PRIMARY KEY"'),
        'ibmi snowflake': unsupported,
      },
    );

    it('resolves attributes to the column names of their model', () => {
      const LineItem = sequelize.define(
        'LineItem',
        {
          unitPrice: DataTypes.INTEGER,
          quantity: DataTypes.INTEGER,
          total: {
            type: DataTypes.INTEGER,
            generatedAs: sql`${sql.attribute('unitPrice')} * ${sql.attribute('quantity')}`,
          },
        },
        { underscored: true },
      );

      expectPerDialect(
        () =>
          sequelize.dialect.queryGenerator.attributeToSql(
            LineItem.modelDefinition.attributes.get('total')!,
          ),
        {
          default: 'INTEGER GENERATED ALWAYS AS ("unit_price" * "quantity") STORED',
          'mariadb mysql sqlite3': 'INTEGER GENERATED ALWAYS AS (`unit_price` * `quantity`) STORED',
          mssql: 'AS CAST([unit_price] * [quantity] AS INTEGER) PERSISTED',
          db2: 'INTEGER GENERATED ALWAYS AS ("unit_price" * "quantity")',
          oracle: 'INTEGER GENERATED ALWAYS AS ("unit_price" * "quantity") VIRTUAL NULL',
          'ibmi snowflake': unsupported,
        },
      );
    });
  });

  describe('quoteIdentifiers: false', () => {
    allowDeprecationsInSuite(['SEQUELIZE0023']);

    const testUnquotedSql = createAttributeTester(
      () => createSequelizeInstance({ quoteIdentifiers: false }).dialect.queryGenerator,
    );

    testUnquotedSql(
      { type: 'INTEGER', references: { table: 'Bar' } },
      {
        default: 'INTEGER REFERENCES `Bar` (`id`)',
        'postgres snowflake': 'INTEGER REFERENCES Bar (id)',
        'db2 ibmi': 'INTEGER REFERENCES "Bar" ("id")',
        mssql: 'INTEGER NULL REFERENCES [Bar] ([id])',
        oracle: 'INTEGER NULL REFERENCES Bar (id)',
      },
    );

    testUnquotedSql(
      { type: 'INTEGER', references: { table: 'Bar', key: 'pk' } },
      {
        default: 'INTEGER REFERENCES `Bar` (`pk`)',
        'postgres snowflake': 'INTEGER REFERENCES Bar (pk)',
        'db2 ibmi': 'INTEGER REFERENCES "Bar" ("pk")',
        mssql: 'INTEGER NULL REFERENCES [Bar] ([pk])',
        oracle: 'INTEGER NULL REFERENCES Bar (pk)',
      },
    );

    testUnquotedSql(
      { type: 'INTEGER', references: { table: 'Bar' }, onDelete: 'CASCADE' },
      {
        default: 'INTEGER REFERENCES `Bar` (`id`) ON DELETE CASCADE',
        'postgres snowflake': 'INTEGER REFERENCES Bar (id) ON DELETE CASCADE',
        'db2 ibmi': 'INTEGER REFERENCES "Bar" ("id") ON DELETE CASCADE',
        mssql: 'INTEGER NULL REFERENCES [Bar] ([id]) ON DELETE CASCADE',
        oracle: 'INTEGER NULL REFERENCES Bar (id) ON DELETE CASCADE',
      },
    );

    testUnquotedSql(
      { type: 'INTEGER', references: { table: 'Bar' }, onUpdate: 'RESTRICT' },
      {
        default: 'INTEGER REFERENCES `Bar` (`id`) ON UPDATE RESTRICT',
        'postgres snowflake': 'INTEGER REFERENCES Bar (id) ON UPDATE RESTRICT',
        'db2 ibmi': 'INTEGER REFERENCES "Bar" ("id") ON UPDATE RESTRICT',
        mssql: 'INTEGER NULL REFERENCES [Bar] ([id]) ON UPDATE RESTRICT',
        oracle: 'INTEGER NULL REFERENCES Bar (id)',
      },
    );

    testUnquotedSql(
      { type: 'INTEGER', references: { table: 'Bar' }, onDelete: 'CASCADE', onUpdate: 'RESTRICT' },
      {
        default: 'INTEGER REFERENCES `Bar` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT',
        'postgres snowflake': 'INTEGER REFERENCES Bar (id) ON DELETE CASCADE ON UPDATE RESTRICT',
        'db2 ibmi': 'INTEGER REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE RESTRICT',
        mssql: 'INTEGER NULL REFERENCES [Bar] ([id]) ON DELETE CASCADE ON UPDATE RESTRICT',
        oracle: 'INTEGER NULL REFERENCES Bar (id) ON DELETE CASCADE',
      },
    );

    testUnquotedSql(
      { type: 'INTEGER', references: { table: { tableName: 'Bar', schema: 'myschema' } } },
      {
        default: 'INTEGER REFERENCES `myschema`.`Bar` (`id`)',
        'postgres snowflake': 'INTEGER REFERENCES myschema.Bar (id)',
        'db2 ibmi': 'INTEGER REFERENCES "myschema"."Bar" ("id")',
        mssql: 'INTEGER NULL REFERENCES [myschema].[Bar] ([id])',
        sqlite3: 'INTEGER REFERENCES `myschema.Bar` (`id`)',
        oracle: 'INTEGER NULL REFERENCES myschema.Bar (id)',
      },
    );

    testUnquotedSql(
      { type: 'INTEGER', references: { table: 'Bar' } },
      {
        default: 'INTEGER REFERENCES `Bar` (`id`)',
        'postgres snowflake': 'INTEGER REFERENCES Bar (id)',
        'db2 ibmi': 'INTEGER REFERENCES "Bar" ("id")',
        mssql: 'INTEGER NULL REFERENCES [Bar] ([id])',
        oracle: 'INTEGER NULL REFERENCES Bar (id)',
      },
      { context: 'addColumn', tableOrModel: 'myTable' },
    );

    testUnquotedSql(
      {
        type: 'INTEGER',
        allowNull: false,
        autoIncrement: true,
        defaultValue: 1,
        references: { table: 'Bar' },
        onDelete: 'CASCADE',
        onUpdate: 'RESTRICT',
      },
      {
        default:
          'INTEGER NOT NULL auto_increment DEFAULT 1 REFERENCES `Bar` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT',
        postgres:
          'INTEGER NOT NULL SERIAL DEFAULT 1 REFERENCES Bar (id) ON DELETE CASCADE ON UPDATE RESTRICT',
        mssql:
          'INTEGER NOT NULL IDENTITY(1,1) DEFAULT 1 REFERENCES [Bar] ([id]) ON DELETE CASCADE ON UPDATE RESTRICT',
        sqlite3:
          'INTEGER NOT NULL DEFAULT 1 REFERENCES `Bar` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT',
        snowflake:
          'INTEGER NOT NULL AUTOINCREMENT DEFAULT 1 REFERENCES Bar (id) ON DELETE CASCADE ON UPDATE RESTRICT',
        db2: 'INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY(START WITH 1, INCREMENT BY 1) DEFAULT 1 REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE RESTRICT',
        ibmi: 'INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY (START WITH 1, INCREMENT BY 1) DEFAULT 1 REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE RESTRICT',
        oracle:
          ' NUMBER(*,0) GENERATED BY DEFAULT ON NULL AS IDENTITY REFERENCES Bar (id) ON DELETE CASCADE',
      },
    );

    testUnquotedSql(
      { type: 'INTEGER', after: 'Bar' },
      {
        default: 'INTEGER',
        'mariadb mysql': 'INTEGER AFTER `Bar`',
        'mssql oracle': 'INTEGER NULL',
        snowflake: 'INTEGER AFTER Bar',
        ibmi: 'INTEGER AFTER "Bar"',
      },
    );

    testUnquotedSql(
      { type: 'INTEGER', comment: 'Test' },
      {
        default: "INTEGER COMMENT 'Test'",
        'sqlite3 ibmi': 'INTEGER',
        postgres: new Error(`Cannot read properties of undefined (reading 'toLowerCase')`),
        mssql: 'INTEGER NULL COMMENT Test',
        db2: 'INTEGER COMMENT Test',
        oracle: 'INTEGER NULL',
      },
      { context: 'addColumn', tableOrModel: { tableName: 'bar', schema: 'foo' } },
    );
  });
});
