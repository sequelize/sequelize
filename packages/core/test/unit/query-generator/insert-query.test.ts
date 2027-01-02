import { DataTypes, ParameterStyle, fn, literal } from '@sequelize/core';
import { expect } from 'chai';
import {
  allowDeprecationsInSuite,
  beforeAll2,
  createSequelizeInstance,
  expectPerDialect,
  expectsql,
  sequelize,
} from '../../support.js';

describe('QueryGenerator#insertQuery', () => {
  const queryGenerator = sequelize.queryGenerator;
  const dialect = sequelize.dialect;

  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'User',
      {
        firstName: DataTypes.STRING,
      },
      { timestamps: false },
    );

    const AutoIncrementModel = sequelize.define(
      'AutoIncrementModel',
      {
        day: DataTypes.DATEONLY,
      },
      { timestamps: false },
    );

    return { User, AutoIncrementModel };
  });

  it('binds string, number and null values', () => {
    expectsql(
      queryGenerator.insertQuery('myTable', { firstName: 'John', age: 42, lastName: null }),
      {
        query: {
          default:
            'INSERT INTO [myTable] ([firstName],[age],[lastName]) VALUES ($sequelize_1,$sequelize_2,$sequelize_3);',
          'db2 ibmi':
            'SELECT * FROM FINAL TABLE (INSERT INTO [myTable] ([firstName],[age],[lastName]) VALUES ($sequelize_1,$sequelize_2,$sequelize_3));',
        },
        bind: { default: { sequelize_1: 'John', sequelize_2: 42, sequelize_3: null } },
      },
    );
  });

  it('does not alter strings that contain special characters', () => {
    expectsql(
      queryGenerator.insertQuery('myTable', {
        firstName: `foo';DROP TABLE myTable;`,
        data: JSON.stringify({ info: 'Look ma a " quote' }),
      }),
      {
        query: {
          default: 'INSERT INTO [myTable] ([firstName],[data]) VALUES ($sequelize_1,$sequelize_2);',
          'db2 ibmi':
            'SELECT * FROM FINAL TABLE (INSERT INTO [myTable] ([firstName],[data]) VALUES ($sequelize_1,$sequelize_2));',
        },
        bind: {
          default: {
            sequelize_1: `foo';DROP TABLE myTable;`,
            sequelize_2: '{"info":"Look ma a \\" quote"}',
          },
        },
      },
    );
  });

  it('binds Buffer values', () => {
    const insertBuffer = () =>
      queryGenerator.insertQuery('myTable', { data: Buffer.from('Sequelize') });

    const ibmiError = new Error(
      'is not a valid string. Only the string type is accepted for non-binary strings.',
    );

    expectsql(() => insertBuffer().query, {
      default: 'INSERT INTO [myTable] ([data]) VALUES ($sequelize_1);',
      db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "myTable" ("data") VALUES ($sequelize_1));',
      ibmi: ibmiError,
    });
    expectPerDialect(() => insertBuffer().bind, {
      default: { sequelize_1: Buffer.from('Sequelize') },
      ibmi: ibmiError,
    });
  });

  it('supports function calls as values', () => {
    expectsql(queryGenerator.insertQuery('myTable', { createdAt: fn('NOW') }), {
      query: {
        default: 'INSERT INTO [myTable] ([createdAt]) VALUES (NOW());',
        'db2 ibmi':
          'SELECT * FROM FINAL TABLE (INSERT INTO [myTable] ([createdAt]) VALUES (NOW()));',
      },
      bind: { default: {} },
    });
  });

  it('inserts a row with only default values if no values are provided', () => {
    expectsql(queryGenerator.insertQuery('myTable', {}), {
      query: {
        default: 'INSERT INTO [myTable] VALUES ();',
        'mssql postgres sqlite3': 'INSERT INTO [myTable] DEFAULT VALUES;',
        db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "myTable");',
        ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "myTable" VALUES ())',
      },
      bind: { default: {} },
    });
  });

  it('supports a table with a schema', () => {
    expectsql(
      queryGenerator.insertQuery(
        { tableName: 'myTable', schema: 'mySchema' },
        { firstName: 'John' },
      ),
      {
        query: {
          default: 'INSERT INTO [mySchema].[myTable] ([firstName]) VALUES ($sequelize_1);',
          sqlite3: 'INSERT INTO `mySchema.myTable` (`firstName`) VALUES ($sequelize_1);',
          'db2 ibmi':
            'SELECT * FROM FINAL TABLE (INSERT INTO [mySchema].[myTable] ([firstName]) VALUES ($sequelize_1));',
        },
        bind: { default: { sequelize_1: 'John' } },
      },
    );
  });

  it('omits the schema if it is the default schema', () => {
    const { query } = queryGenerator.insertQuery(
      { tableName: 'myTable', schema: dialect.getDefaultSchema() },
      { firstName: 'John' },
    );

    expectsql(query, {
      default: 'INSERT INTO [myTable] ([firstName]) VALUES ($sequelize_1);',
      'db2 ibmi':
        'SELECT * FROM FINAL TABLE (INSERT INTO [myTable] ([firstName]) VALUES ($sequelize_1));',
    });
  });

  it('uses the schema option of the Sequelize instance by default', () => {
    const schemaSequelize = createSequelizeInstance({ schema: 'mySchema' });

    const { query } = schemaSequelize.queryGenerator.insertQuery('myTable', { firstName: 'John' });

    expectsql(query, {
      default: 'INSERT INTO [mySchema].[myTable] ([firstName]) VALUES ($sequelize_1);',
      sqlite3: 'INSERT INTO `mySchema.myTable` (`firstName`) VALUES ($sequelize_1);',
      'db2 ibmi':
        'SELECT * FROM FINAL TABLE (INSERT INTO [mySchema].[myTable] ([firstName]) VALUES ($sequelize_1));',
    });
  });

  // you'll find more replacement tests in query-generator tests
  it('parses named replacements in literals', () => {
    const { User } = vars;

    const { query, bind } = queryGenerator.insertQuery(
      User.table,
      {
        firstName: literal(':name'),
      },
      {},
      {
        replacements: {
          name: 'Zoe',
        },
      },
    );

    expectsql(query, {
      default: `INSERT INTO [Users] ([firstName]) VALUES ('Zoe');`,
      mssql: `INSERT INTO [Users] ([firstName]) VALUES (N'Zoe');`,
      db2: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ('Zoe'));`,
      ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ('Zoe'))`,
    });
    expect(bind).to.deep.eq({});
  });

  it('supports named bind parameters in literals', () => {
    const { User } = vars;

    const { query, bind } = queryGenerator.insertQuery(User.table, {
      firstName: 'John',
      lastName: literal('$lastName'),
      username: 'jd',
    });

    expectsql(query, {
      default: `INSERT INTO [Users] ([firstName],[lastName],[username]) VALUES ($sequelize_1,$lastName,$sequelize_2);`,
      db2: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName","lastName","username") VALUES ($sequelize_1,$lastName,$sequelize_2));`,
      ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName","lastName","username") VALUES ($sequelize_1,$lastName,$sequelize_2))`,
    });

    expect(bind).to.deep.eq({
      sequelize_1: 'John',
      sequelize_2: 'jd',
    });
  });

  it('parses positional bind parameters in literals', () => {
    const { User } = vars;

    const { query, bind } = queryGenerator.insertQuery(User.table, {
      firstName: 'John',
      lastName: literal('$1'),
      username: 'jd',
    });

    // lastName's bind position being changed from $1 to $2 is intentional: bind array order must match their order in the query in some dialects.
    expectsql(query, {
      default: `INSERT INTO [Users] ([firstName],[lastName],[username]) VALUES ($sequelize_1,$1,$sequelize_2);`,
      db2: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName","lastName","username") VALUES ($sequelize_1,$1,$sequelize_2));`,
      ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName","lastName","username") VALUES ($sequelize_1,$1,$sequelize_2))`,
    });
    expect(bind).to.deep.eq({
      sequelize_1: 'John',
      sequelize_2: 'jd',
    });
  });

  it('omits nullish values if omitNull is true', () => {
    const { User } = vars;

    const { query, bind } = queryGenerator.insertQuery(
      User.table,
      { firstName: 'John', lastName: null },
      {},
      { omitNull: true },
    );

    expectsql(query, {
      default: `INSERT INTO [Users] ([firstName]) VALUES ($sequelize_1);`,
      db2: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1));`,
      ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1))`,
    });
    expect(bind).to.deep.eq({ sequelize_1: 'John' });
  });

  it('uses the omitNull option of the Sequelize instance by default', () => {
    const { User } = vars;
    const omitNullSequelize = createSequelizeInstance({ omitNull: true });

    const { query, bind } = omitNullSequelize.queryGenerator.insertQuery(User.table, {
      firstName: 'John',
      lastName: null,
      username: undefined,
    });

    expectsql(query, {
      default: `INSERT INTO [Users] ([firstName]) VALUES ($sequelize_1);`,
      db2: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1));`,
      ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1))`,
    });
    expect(bind).to.deep.eq({ sequelize_1: 'John' });
  });

  it('keeps nullish values if omitNull is false, even if the Sequelize instance sets it', () => {
    const { User } = vars;
    const omitNullSequelize = createSequelizeInstance({ omitNull: true });

    const { query } = omitNullSequelize.queryGenerator.insertQuery(
      User.table,
      { firstName: 'John', lastName: null },
      {},
      { omitNull: false },
    );

    expectsql(query, {
      default: `INSERT INTO [Users] ([firstName],[lastName]) VALUES ($sequelize_1,$sequelize_2);`,
      db2: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName","lastName") VALUES ($sequelize_1,$sequelize_2));`,
      ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName","lastName") VALUES ($sequelize_1,$sequelize_2))`,
    });
  });

  it('throws an error if the bindParam option is used', () => {
    const { User } = vars;

    expect(() => {
      queryGenerator.insertQuery(
        User.table,
        {
          firstName: 'John',
          lastName: literal('$1'),
          username: 'jd',
        },
        {},
        // @ts-expect-error -- intentionally testing deprecated option
        { bindParam: false },
      );
    }).to.throw('The bindParam option has been removed. Use parameterStyle instead.');
  });

  it('parses bind parameters in literals even with parameterStyle: REPLACEMENT', () => {
    const { User } = vars;

    const { query, bind } = queryGenerator.insertQuery(
      User.table,
      {
        firstName: 'John',
        lastName: literal('$1'),
        username: 'jd',
      },
      {},
      {
        parameterStyle: ParameterStyle.REPLACEMENT,
      },
    );

    expectsql(query, {
      default: `INSERT INTO [Users] ([firstName],[lastName],[username]) VALUES ('John',$1,'jd');`,
      mssql: `INSERT INTO [Users] ([firstName],[lastName],[username]) VALUES (N'John',$1,N'jd');`,
      db2: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName","lastName","username") VALUES ('John',$1,'jd'));`,
      ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName","lastName","username") VALUES ('John',$1,'jd'))`,
    });
    expect(bind).to.be.undefined;
  });

  it('throws an error if returning is used with parameterStyle: REPLACEMENT on a dialect that returns into binds', () => {
    if (!dialect.supports.returnIntoValues) {
      return;
    }

    const { User } = vars;

    expect(() => {
      queryGenerator.insertQuery(
        User.table,
        { firstName: 'John' },
        {},
        { returning: true, parameterStyle: ParameterStyle.REPLACEMENT },
      );
    }).to.throw(
      `The ${dialect.name} dialect requires bind parameters for insert queries that use the returning option.`,
    );
  });

  it('inserts the default value of auto-increment attributes set to null', () => {
    const { AutoIncrementModel } = vars;

    const { query } = queryGenerator.insertQuery(
      AutoIncrementModel.table,
      { id: null },
      AutoIncrementModel.getAttributes(),
    );

    expectsql(query, {
      default: 'INSERT INTO [AutoIncrementModels] ([id]) VALUES (DEFAULT);',
      'mysql mariadb sqlite3': 'INSERT INTO `AutoIncrementModels` (`id`) VALUES (NULL);',
      mssql: 'INSERT INTO [AutoIncrementModels] DEFAULT VALUES;',
      db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "AutoIncrementModels" ("id") VALUES (DEFAULT));',
      ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "AutoIncrementModels" ("id") VALUES (DEFAULT))',
    });
  });

  if (sequelize.dialect.supports.inserts.updateOnDuplicate) {
    it('does not update auto-increment attributes set to null', () => {
      const { User } = vars;

      const { query } = queryGenerator.insertQuery(
        User.table,
        { id: null, firstName: 'a' },
        User.getAttributes(),
        { updateOnDuplicate: ['id', 'firstName'], upsertKeys: ['firstName'] },
      );

      expectsql(query, {
        default:
          'INSERT INTO [Users] ([id],[firstName]) VALUES (NULL,$sequelize_1) ON DUPLICATE KEY UPDATE [id]=[Users].[id],[firstName]=$sequelize_1;',
        postgres:
          'INSERT INTO "Users" ("id","firstName") VALUES (DEFAULT,$sequelize_1) ON CONFLICT ("firstName") DO UPDATE SET "id"="Users"."id","firstName"=EXCLUDED."firstName";',
        sqlite3:
          'INSERT INTO `Users` (`id`,`firstName`) VALUES (NULL,$sequelize_1) ON CONFLICT (`firstName`) DO UPDATE SET `id`=`Users`.`id`,`firstName`=EXCLUDED.`firstName`;',
      });
    });
  }

  // This test was added due to a regression where these values were being converted to strings
  it('binds number values', () => {
    if (!sequelize.dialect.supports.dataTypes.ARRAY) {
      return;
    }

    const { User } = vars;

    const { query, bind } = queryGenerator.insertQuery(User.tableName, {
      numbers: [1, 2, 3],
    });

    expectsql(query, {
      default: `INSERT INTO "Users" ([numbers]) VALUES ($sequelize_1);`,
      db2: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("numbers") VALUES ($sequelize_1));`,
      ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("numbers") VALUES ($sequelize_1))`,
    });
    expect(bind).to.deep.eq({
      sequelize_1: [1, 2, 3],
    });
  });

  if (dialect.supports.inserts.ignoreDuplicates !== false) {
    it('supports ignoreDuplicates: true', () => {
      const { query, bind } = queryGenerator.insertQuery(
        'myTable',
        { firstName: 'John' },
        {},
        { ignoreDuplicates: true },
      );

      expectsql(query, {
        default: 'INSERT IGNORE INTO [myTable] ([firstName]) VALUES ($sequelize_1);',
        postgres:
          'INSERT INTO "myTable" ("firstName") VALUES ($sequelize_1) ON CONFLICT DO NOTHING;',
        sqlite3: 'INSERT OR IGNORE INTO `myTable` (`firstName`) VALUES ($sequelize_1);',
      });
      expect(bind).to.deep.eq({ sequelize_1: 'John' });
    });
  }

  describe('returning', () => {
    it('returns all columns with returning: true if the attributes are not provided', () => {
      if (dialect.supports.returnIntoValues) {
        return;
      }

      const { query, bind } = queryGenerator.insertQuery(
        'myTable',
        { firstName: 'John' },
        {},
        { returning: true },
      );

      expectsql(query, {
        default: 'INSERT INTO [myTable] ([firstName]) VALUES ($sequelize_1) RETURNING *;',
        // TODO: insertQuery should throw if returning is not supported
        'mariadb mysql snowflake': 'INSERT INTO [myTable] ([firstName]) VALUES ($sequelize_1);',
        mssql: 'INSERT INTO [myTable] ([firstName]) OUTPUT INSERTED.* VALUES ($sequelize_1);',
        'db2 ibmi':
          'SELECT * FROM FINAL TABLE (INSERT INTO [myTable] ([firstName]) VALUES ($sequelize_1));',
      });
      expect(bind).to.deep.eq({ sequelize_1: 'John' });
    });

    if (dialect.supports.inserts.ignoreDuplicates !== false && dialect.supports.returnValues) {
      it('supports returning: true with ignoreDuplicates: true', () => {
        const { query, bind } = queryGenerator.insertQuery(
          'myTable',
          { firstName: 'John' },
          {},
          { ignoreDuplicates: true, returning: true },
        );

        expectsql(query, {
          postgres:
            'INSERT INTO "myTable" ("firstName") VALUES ($sequelize_1) ON CONFLICT DO NOTHING RETURNING *;',
          sqlite3:
            'INSERT OR IGNORE INTO `myTable` (`firstName`) VALUES ($sequelize_1) RETURNING *;',
        });
        expect(bind).to.deep.eq({ sequelize_1: 'John' });
      });
    }

    it('supports returning: true', () => {
      const { User } = vars;

      const { query } = queryGenerator.insertQuery(
        User.table,
        {
          firstName: 'John',
        },
        User.getAttributes(),
        {
          returning: true,
        },
      );

      expectsql(query, {
        default: `INSERT INTO [Users] ([firstName]) VALUES ($sequelize_1) RETURNING [id], [firstName];`,
        // TODO: insertQuery should throw if returning is not supported
        'mysql mariadb': `INSERT INTO \`Users\` (\`firstName\`) VALUES ($sequelize_1);`,
        // TODO: insertQuery should throw if returning is not supported
        snowflake: `INSERT INTO "Users" ("firstName") VALUES ($sequelize_1);`,
        mssql:
          'INSERT INTO [Users] ([firstName]) OUTPUT INSERTED.[id], INSERTED.[firstName] VALUES ($sequelize_1);',
        db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1));',
        ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1))',
        oracle: `INSERT INTO "Users" ("firstName") VALUES ($sequelize_1) RETURNING "id", "firstName" INTO :2,:3;`,
      });
    });

    it('supports array of strings (column names)', () => {
      if (dialect.supports.returnIntoValues) {
        return;
      }

      const { User } = vars;

      const { query } = queryGenerator.insertQuery(
        User.table,
        {
          firstName: 'John',
        },
        User.getAttributes(),
        {
          returning: ['*', 'myColumn'],
        },
      );

      expectsql(query, {
        default: `INSERT INTO [Users] ([firstName]) VALUES ($sequelize_1) RETURNING [*], [myColumn];`,
        // TODO: insertQuery should throw if returning is not supported
        'mysql mariadb': `INSERT INTO \`Users\` (\`firstName\`) VALUES ($sequelize_1);`,
        // TODO: insertQuery should throw if returning is not supported
        snowflake: `INSERT INTO "Users" ("firstName") VALUES ($sequelize_1);`,
        mssql:
          'INSERT INTO [Users] ([firstName]) OUTPUT INSERTED.[*], INSERTED.[myColumn] VALUES ($sequelize_1);',
        // TODO: should only select specified columns
        db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1));',
        ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1))',
      });
    });

    it('supports array of literals', () => {
      if (dialect.supports.returnIntoValues) {
        return;
      }

      const { User } = vars;

      expectsql(
        () => {
          return queryGenerator.insertQuery(
            User.table,
            {
              firstName: 'John',
            },
            User.getAttributes(),
            {
              returning: [literal('*')],
            },
          ).query;
        },
        {
          default: `INSERT INTO [Users] ([firstName]) VALUES ($sequelize_1) RETURNING *;`,
          // TODO: insertQuery should throw if returning is not supported
          'mysql mariadb': `INSERT INTO \`Users\` (\`firstName\`) VALUES ($sequelize_1);`,
          // TODO: insertQuery should throw if returning is not supported
          snowflake: `INSERT INTO "Users" ("firstName") VALUES ($sequelize_1);`,
          mssql: new Error(
            'literal() cannot be used in the "returning" option array in mssql. Use col(), or a string instead.',
          ),
          // TODO: should only select specified columns
          db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1));',
          ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ($sequelize_1))',
        },
      );
    });

    it('binds date values', () => {
      const result = queryGenerator.insertQuery('myTable', {
        birthday: new Date('2011-03-27T10:01:55Z'),
      });
      expectsql(result, {
        query: {
          default: 'INSERT INTO [myTable] ([birthday]) VALUES ($sequelize_1);',
          'db2 ibmi':
            'SELECT * FROM FINAL TABLE (INSERT INTO "myTable" ("birthday") VALUES ($sequelize_1));',
          oracle: `INSERT INTO "myTable" ("birthday") VALUES ($sequelize_1);`,
        },
        bind: {
          mysql: {
            sequelize_1: '2011-03-27 10:01:55.000',
          },
          mariadb: {
            sequelize_1: '2011-03-27 10:01:55.000',
          },
          db2: {
            sequelize_1: '2011-03-27 10:01:55.000',
          },
          ibmi: {
            sequelize_1: '2011-03-27 10:01:55.000',
          },
          snowflake: {
            sequelize_1: '2011-03-27 10:01:55.000 +00:00',
          },
          sqlite3: {
            sequelize_1: '2011-03-27 10:01:55.000 +00:00',
          },
          postgres: {
            sequelize_1: '2011-03-27 10:01:55.000 +00:00',
          },
          mssql: {
            sequelize_1: '2011-03-27 10:01:55.000 +00:00',
          },
          oracle: {
            sequelize_1: {
              type: 'DB_TYPE_TIMESTAMP_LTZ',
              val: new Date('2011-03-27T10:01:55Z'),
            },
          },
        },
      });
    });

    it('binds date-only values', () => {
      const Event = sequelize.define('Event', { day: DataTypes.DATEONLY }, { timestamps: false });

      for (const day of ['2011-03-27', new Date('2011-03-27T22:01:55Z')]) {
        const result = queryGenerator.insertQuery(Event.table, { day }, Event.getAttributes());
        expectsql(result, {
          query: {
            default: 'INSERT INTO [Events] ([day]) VALUES ($sequelize_1);',
            'db2 ibmi':
              'SELECT * FROM FINAL TABLE (INSERT INTO "Events" ("day") VALUES ($sequelize_1));',
            oracle: `INSERT INTO "Events" ("day") VALUES (TO_DATE($sequelize_1, 'YYYY-MM-DD'));`,
          },
          bind: {
            default: { sequelize_1: '2011-03-27' },
          },
        });
      }
    });

    it('binds boolean values', () => {
      const result = queryGenerator.insertQuery('myTable', { positive: true, negative: false });
      expectsql(result, {
        query: {
          default:
            'INSERT INTO [myTable] ([positive],[negative]) VALUES ($sequelize_1,$sequelize_2);',
          'db2 ibmi':
            'SELECT * FROM FINAL TABLE (INSERT INTO "myTable" ("positive","negative") VALUES ($sequelize_1,$sequelize_2));',
        },
        bind: {
          sqlite3: {
            sequelize_1: 1,
            sequelize_2: 0,
          },
          mysql: {
            sequelize_1: 1,
            sequelize_2: 0,
          },
          mariadb: {
            sequelize_1: 1,
            sequelize_2: 0,
          },
          mssql: {
            sequelize_1: 1,
            sequelize_2: 0,
          },
          postgres: {
            sequelize_1: true,
            sequelize_2: false,
          },
          db2: {
            sequelize_1: true,
            sequelize_2: false,
          },
          ibmi: {
            sequelize_1: 1,
            sequelize_2: 0,
          },
          snowflake: {
            sequelize_1: true,
            sequelize_2: false,
          },
          oracle: {
            sequelize_1: '1',
            sequelize_2: '0',
          },
        },
      });
    });

    // TODO: Should we ignore undefined values instead? undefined is closer to "missing property" than null
    it('treats undefined as null', () => {
      const { query, bind } = queryGenerator.insertQuery('myTable', {
        value: undefined,
        name: 'bar',
      });
      expectsql(query, {
        default: 'INSERT INTO [myTable] ([value],[name]) VALUES ($sequelize_1,$sequelize_2);',
        'db2 ibmi':
          'SELECT * FROM FINAL TABLE (INSERT INTO "myTable" ("value","name") VALUES ($sequelize_1,$sequelize_2));',
      });

      expect(bind).to.deep.eq({
        sequelize_1: null,
        sequelize_2: 'bar',
      });
    });
  });

  describe('with quoteIdentifiers: false', () => {
    allowDeprecationsInSuite(['SEQUELIZE0023']);

    it('only quotes identifiers on dialects that always require it', () => {
      const unquotedSequelize = createSequelizeInstance({ quoteIdentifiers: false });

      expectsql(
        unquotedSequelize.queryGenerator.insertQuery(
          { tableName: 'myTable', schema: 'mySchema' },
          { firstName: `foo';DROP TABLE mySchema.myTable;`, age: 42, createdAt: fn('NOW') },
        ),
        {
          query: {
            default:
              'INSERT INTO [mySchema].[myTable] ([firstName],[age],[createdAt]) VALUES ($sequelize_1,$sequelize_2,NOW());',
            sqlite3:
              'INSERT INTO `mySchema.myTable` (`firstName`,`age`,`createdAt`) VALUES ($sequelize_1,$sequelize_2,NOW());',
            'oracle postgres snowflake':
              'INSERT INTO mySchema.myTable (firstName,age,createdAt) VALUES ($sequelize_1,$sequelize_2,NOW());',
            'db2 ibmi':
              'SELECT * FROM FINAL TABLE (INSERT INTO [mySchema].[myTable] ([firstName],[age],[createdAt]) VALUES ($sequelize_1,$sequelize_2,NOW()));',
          },
          bind: {
            default: { sequelize_1: `foo';DROP TABLE mySchema.myTable;`, sequelize_2: 42 },
          },
        },
      );
    });
  });
});
