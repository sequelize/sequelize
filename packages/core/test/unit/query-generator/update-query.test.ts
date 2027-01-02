import { DataTypes, ParameterStyle, col, fn, literal } from '@sequelize/core';
import { expect } from 'chai';
import {
  allowDeprecationsInSuite,
  beforeAll2,
  createSequelizeInstance,
  expectsql,
  sequelize,
} from '../../support.js';

describe('QueryGenerator#updateQuery', () => {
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

    const Member = sequelize.define(
      'Member',
      {
        teamId: { type: DataTypes.INTEGER, primaryKey: true, columnName: 'team_id' },
        userId: { type: DataTypes.INTEGER, primaryKey: true, columnName: 'user_id' },
        role: DataTypes.STRING,
      },
      { timestamps: false },
    );

    return { User, Member };
  });

  // you'll find more replacement tests in query-generator tests
  it('parses named replacements in literals', async () => {
    const { User } = vars;

    const { query, bind } = queryGenerator.updateQuery(
      User.table,
      {
        firstName: literal(':name'),
      },
      literal('name = :name'),
      {
        replacements: {
          name: 'Zoe',
        },
      },
    );

    expectsql(query, {
      default: `UPDATE [Users] SET [firstName]='Zoe' WHERE name = 'Zoe'`,
      mssql: `UPDATE [Users] SET [firstName]=N'Zoe' WHERE name = N'Zoe'`,
      db2: `SELECT * FROM FINAL TABLE (UPDATE "Users" SET "firstName"='Zoe' WHERE name = 'Zoe');`,
    });
    expect(bind).to.deep.eq({});
  });

  it('generates extra bind params', async () => {
    const { User } = vars;

    const { query, bind } = queryGenerator.updateQuery(
      User.table,
      {
        firstName: 'John',
        lastName: literal('$1'),
        username: 'jd',
      },
      {},
    );

    // lastName's bind position being changed from $1 to $2 is intentional
    expectsql(query, {
      default: 'UPDATE [Users] SET [firstName]=$sequelize_1,[lastName]=$1,[username]=$sequelize_2',
      db2: `SELECT * FROM FINAL TABLE (UPDATE "Users" SET "firstName"=$sequelize_1,"lastName"=$1,"username"=$sequelize_2);`,
    });
    expect(bind).to.deep.eq({
      sequelize_1: 'John',
      sequelize_2: 'jd',
    });
  });

  it('still binds conditions that follow an Op.is/Op.isNot comparison in the same WHERE clause', async () => {
    const { User } = vars;

    const { query, bind } = queryGenerator.updateQuery(
      User.table,
      {
        firstName: 'John',
      },
      {
        lastName: null,
        username: 'jd',
      },
    );

    expectsql(query, {
      default: `UPDATE [Users] SET [firstName]=$sequelize_1 WHERE [lastName] IS NULL AND [username] = $sequelize_2`,
      db2: `SELECT * FROM FINAL TABLE (UPDATE "Users" SET "firstName"=$sequelize_1 WHERE "lastName" IS NULL AND "username" = $sequelize_2);`,
    });
    expect(bind).to.deep.eq({
      sequelize_1: 'John',
      sequelize_2: 'jd',
    });
  });

  if (dialect.supports.jsonExtraction.quoted) {
    it('binds a scalar compared against a JSON path extraction as a plain value, not as a JSON document', () => {
      const { query, bind } = queryGenerator.updateQuery(
        'JsonUsers',
        {
          name: 'John',
        },
        {
          data: {
            field: {
              deep: true,
            },
          },
        },
      );

      expectsql(query, {
        postgres: `UPDATE "JsonUsers" SET "name"=$sequelize_1 WHERE "data"#>ARRAY['field','deep']::VARCHAR(255)[] = $sequelize_2`,
        mysql: `UPDATE \`JsonUsers\` SET \`name\`=$sequelize_1 WHERE json_extract(\`data\`,'$.field.deep') = CAST($sequelize_2 AS JSON)`,
        mariadb: `UPDATE \`JsonUsers\` SET \`name\`=$sequelize_1 WHERE json_compact(json_extract(\`data\`,'$.field.deep')) = $sequelize_2`,
        oracle: `UPDATE "JsonUsers" SET "name"=$sequelize_1 WHERE json_value("data",'$.field.deep') = $sequelize_2`,
      });
      expect(bind).to.deep.eq({
        sequelize_1: 'John',
        sequelize_2: 'true',
      });
    });

    it('applies the same JSON path extraction type to every value of an Op.in comparison', () => {
      const { query, bind } = queryGenerator.updateQuery(
        'JsonUsers',
        {
          name: 'John',
        },
        {
          'data.status': ['a', 'b'],
        },
      );

      expectsql(query, {
        postgres: `UPDATE "JsonUsers" SET "name"=$sequelize_1 WHERE "data"->'status' IN ($sequelize_2, $sequelize_3)`,
        mysql: `UPDATE \`JsonUsers\` SET \`name\`=$sequelize_1 WHERE json_extract(\`data\`,'$.status') IN (CAST($sequelize_2 AS JSON), CAST($sequelize_3 AS JSON))`,
        mariadb: `UPDATE \`JsonUsers\` SET \`name\`=$sequelize_1 WHERE json_compact(json_extract(\`data\`,'$.status')) IN ($sequelize_2, $sequelize_3)`,
        oracle: `UPDATE "JsonUsers" SET "name"=$sequelize_1 WHERE json_value("data",'$.status') IN ($sequelize_2, $sequelize_3)`,
      });
      expect(bind).to.deep.eq({
        sequelize_1: 'John',
        sequelize_2: dialect.name === 'oracle' ? 'a' : '"a"',
        sequelize_3: dialect.name === 'oracle' ? 'b' : '"b"',
      });
    });
  }

  it('throws an error if the bindParam option is used', () => {
    const { User } = vars;

    expect(() => {
      queryGenerator.updateQuery(
        User.table,
        {
          firstName: 'John',
          lastName: literal('$1'),
          username: 'jd',
        },
        literal('first_name = $2'),
        // @ts-expect-error -- intentionally testing deprecated option
        { bindParam: false },
      );
    }).to.throw('The bindParam option has been removed. Use parameterStyle instead.');
  });

  it('does not generate extra bind params with parameterStyle: REPLACEMENT', async () => {
    const { User } = vars;

    const { query, bind } = queryGenerator.updateQuery(
      User.table,
      {
        firstName: 'John',
        lastName: literal('$1'),
        username: 'jd',
      },
      literal('first_name = $2'),
      {
        parameterStyle: ParameterStyle.REPLACEMENT,
      },
    );

    // lastName's bind position being changed from $1 to $2 is intentional
    expectsql(query, {
      default: `UPDATE [Users] SET [firstName]='John',[lastName]=$1,[username]='jd' WHERE first_name = $2`,
      mssql: `UPDATE [Users] SET [firstName]=N'John',[lastName]=$1,[username]=N'jd' WHERE first_name = $2`,
      db2: `SELECT * FROM FINAL TABLE (UPDATE "Users" SET "firstName"='John',"lastName"=$1,"username"='jd' WHERE first_name = $2);`,
    });

    expect(bind).to.be.undefined;
  });

  it('binds date values', () => {
    const result = queryGenerator.updateQuery(
      'myTable',
      {
        date: new Date('2011-03-27T10:01:55Z'),
      },
      { id: 2 },
    );

    expectsql(result, {
      query: {
        default: 'UPDATE [myTable] SET [date]=$sequelize_1 WHERE [id] = $sequelize_2',
        db2: 'SELECT * FROM FINAL TABLE (UPDATE "myTable" SET "date"=$sequelize_1 WHERE "id" = $sequelize_2);',
      },
      bind: {
        mysql: {
          sequelize_1: '2011-03-27 10:01:55.000',
          sequelize_2: 2,
        },
        mariadb: {
          sequelize_1: '2011-03-27 10:01:55.000',
          sequelize_2: 2,
        },
        db2: {
          sequelize_1: '2011-03-27 10:01:55.000',
          sequelize_2: 2,
        },
        ibmi: {
          sequelize_1: '2011-03-27 10:01:55.000',
          sequelize_2: 2,
        },
        snowflake: {
          sequelize_1: '2011-03-27 10:01:55.000 +00:00',
          sequelize_2: 2,
        },
        sqlite3: {
          sequelize_1: '2011-03-27 10:01:55.000 +00:00',
          sequelize_2: 2,
        },
        postgres: {
          sequelize_1: '2011-03-27 10:01:55.000 +00:00',
          sequelize_2: 2,
        },
        mssql: {
          sequelize_1: '2011-03-27 10:01:55.000 +00:00',
          sequelize_2: 2,
        },
        oracle: {
          sequelize_1: {
            type: 'DB_TYPE_TIMESTAMP_LTZ',
            val: new Date('2011-03-27T10:01:55Z'),
          },
          sequelize_2: 2,
        },
      },
    });
  });

  it('binds boolean values', () => {
    const result = queryGenerator.updateQuery(
      'myTable',
      {
        positive: true,
        negative: false,
      },
      { id: 2 },
    );

    expectsql(result, {
      query: {
        default:
          'UPDATE [myTable] SET [positive]=$sequelize_1,[negative]=$sequelize_2 WHERE [id] = $sequelize_3',
        db2: 'SELECT * FROM FINAL TABLE (UPDATE "myTable" SET "positive"=$sequelize_1,"negative"=$sequelize_2 WHERE "id" = $sequelize_3);',
      },
      bind: {
        sqlite3: {
          sequelize_1: 1,
          sequelize_2: 0,
          sequelize_3: 2,
        },
        mysql: {
          sequelize_1: 1,
          sequelize_2: 0,
          sequelize_3: 2,
        },
        mariadb: {
          sequelize_1: 1,
          sequelize_2: 0,
          sequelize_3: 2,
        },
        mssql: {
          sequelize_1: 1,
          sequelize_2: 0,
          sequelize_3: 2,
        },
        postgres: {
          sequelize_1: true,
          sequelize_2: false,
          sequelize_3: 2,
        },
        db2: {
          sequelize_1: true,
          sequelize_2: false,
          sequelize_3: 2,
        },
        ibmi: {
          sequelize_1: 1,
          sequelize_2: 0,
          sequelize_3: 2,
        },
        snowflake: {
          sequelize_1: true,
          sequelize_2: false,
          sequelize_3: 2,
        },
        oracle: {
          sequelize_1: '1',
          sequelize_2: '0',
          sequelize_3: 2,
        },
      },
    });
  });

  // TODO: Should we ignore undefined values instead? undefined is closer to "missing property" than null
  it('treats undefined as null', () => {
    const { query, bind } = queryGenerator.updateQuery(
      'myTable',
      {
        value: undefined,
        name: 'bar',
      },
      { id: 2 },
    );

    expectsql(query, {
      default:
        'UPDATE [myTable] SET [value]=$sequelize_1,[name]=$sequelize_2 WHERE [id] = $sequelize_3',
      db2: 'SELECT * FROM FINAL TABLE (UPDATE "myTable" SET "value"=$sequelize_1,"name"=$sequelize_2 WHERE "id" = $sequelize_3);',
    });

    expect(bind).to.deep.eq({
      sequelize_1: null,
      sequelize_2: 'bar',
      sequelize_3: 2,
    });
  });

  it('binds null values', () => {
    expectsql(queryGenerator.updateQuery('myTable', { bar: 2, nullValue: null }, { name: 'foo' }), {
      query: {
        default:
          'UPDATE [myTable] SET [bar]=$sequelize_1,[nullValue]=$sequelize_2 WHERE [name] = $sequelize_3',
        db2: 'SELECT * FROM FINAL TABLE (UPDATE "myTable" SET "bar"=$sequelize_1,"nullValue"=$sequelize_2 WHERE "name" = $sequelize_3);',
      },
      bind: { default: { sequelize_1: 2, sequelize_2: null, sequelize_3: 'foo' } },
    });
  });

  it('omits null and undefined values if the omitNull option of the Sequelize instance is true', () => {
    const omitNullSequelize = createSequelizeInstance({ omitNull: true });

    expectsql(
      omitNullSequelize.queryGenerator.updateQuery(
        'myTable',
        { bar: 2, nullValue: null, undefinedValue: undefined },
        { name: 'foo' },
      ),
      {
        query: {
          default: 'UPDATE [myTable] SET [bar]=$sequelize_1 WHERE [name] = $sequelize_2',
          db2: 'SELECT * FROM FINAL TABLE (UPDATE "myTable" SET "bar"=$sequelize_1 WHERE "name" = $sequelize_2);',
        },
        bind: { default: { sequelize_1: 2, sequelize_2: 'foo' } },
      },
    );
  });

  it('does not modify special characters in bound strings', () => {
    expectsql(
      queryGenerator.updateQuery(
        'myTable',
        { name: "foo';DROP TABLE myTable;" },
        { name: "'foo'" },
      ),
      {
        query: {
          default: 'UPDATE [myTable] SET [name]=$sequelize_1 WHERE [name] = $sequelize_2',
          db2: 'SELECT * FROM FINAL TABLE (UPDATE "myTable" SET "name"=$sequelize_1 WHERE "name" = $sequelize_2);',
        },
        bind: { default: { sequelize_1: "foo';DROP TABLE myTable;", sequelize_2: "'foo'" } },
      },
    );
  });

  it('supports sql functions and columns as values', () => {
    expectsql(
      queryGenerator.updateQuery('myTable', { bar: fn('NOW'), baz: col('foo') }, { name: 'foo' }),
      {
        query: {
          default: 'UPDATE [myTable] SET [bar]=NOW(),[baz]=[foo] WHERE [name] = $sequelize_1',
          db2: 'SELECT * FROM FINAL TABLE (UPDATE "myTable" SET "bar"=NOW(),"baz"="foo" WHERE "name" = $sequelize_1);',
        },
        bind: { default: { sequelize_1: 'foo' } },
      },
    );
  });

  it('supports a table with a schema', () => {
    const result = queryGenerator.updateQuery(
      { tableName: 'myTable', schema: 'mySchema' },
      { bar: 2 },
      { name: 'foo' },
    );

    expectsql(result, {
      query: {
        default: 'UPDATE [mySchema].[myTable] SET [bar]=$sequelize_1 WHERE [name] = $sequelize_2',
        sqlite3: 'UPDATE `mySchema.myTable` SET `bar`=$sequelize_1 WHERE `name` = $sequelize_2',
        db2: 'SELECT * FROM FINAL TABLE (UPDATE "mySchema"."myTable" SET "bar"=$sequelize_1 WHERE "name" = $sequelize_2);',
      },
      bind: { default: { sequelize_1: 2, sequelize_2: 'foo' } },
    });
  });

  it('supports a table with the default schema', () => {
    const { query } = queryGenerator.updateQuery(
      { tableName: 'myTable', schema: dialect.getDefaultSchema() },
      { bar: 2 },
      { name: 'foo' },
    );

    expectsql(query, {
      default: 'UPDATE [myTable] SET [bar]=$sequelize_1 WHERE [name] = $sequelize_2',
      db2: 'SELECT * FROM FINAL TABLE (UPDATE "myTable" SET "bar"=$sequelize_1 WHERE "name" = $sequelize_2);',
    });
  });

  if (['postgres', 'ibmi'].includes(dialect.name)) {
    describe('limit', () => {
      it('supports composite primary keys and custom column names', () => {
        const { Member } = vars;

        const { query } = queryGenerator.updateQuery(
          Member.table,
          { role: 'admin' },
          {},
          { limit: 1, model: Member },
        );

        expectsql(query, {
          postgres:
            'UPDATE "Members" SET "role"=$sequelize_1 WHERE ("team_id", "user_id") IN (SELECT "team_id", "user_id" FROM "Members" ORDER BY "team_id", "user_id" LIMIT 1)',
          ibmi: 'UPDATE "Members" SET "role"=$sequelize_1 WHERE ("team_id", "user_id") IN (SELECT "team_id", "user_id" FROM "Members" ORDER BY "team_id", "user_id" FETCH NEXT 1 ROWS ONLY)',
        });
      });

      it('throws if the primary key is not known', () => {
        expect(() =>
          queryGenerator.updateQuery('myTable', { bar: 2 }, { name: 'foo' }, { limit: 1 }),
        ).to.throw('Using LIMIT in updateQuery requires specifying a model with a primary key.');
      });
    });
  }

  it('supports a globally set schema', () => {
    const schemaSequelize = createSequelizeInstance({ schema: 'mySchema' });

    const { query } = schemaSequelize.queryGenerator.updateQuery(
      'myTable',
      { bar: 2 },
      { name: 'foo' },
    );

    expectsql(query, {
      default: 'UPDATE [mySchema].[myTable] SET [bar]=$sequelize_1 WHERE [name] = $sequelize_2',
      sqlite3: 'UPDATE `mySchema.myTable` SET `bar`=$sequelize_1 WHERE `name` = $sequelize_2',
      db2: 'SELECT * FROM FINAL TABLE (UPDATE "mySchema"."myTable" SET "bar"=$sequelize_1 WHERE "name" = $sequelize_2);',
    });
  });

  if (!dialect.supports.schemas) {
    it('supports a table with a schema and a custom delimiter', () => {
      const { query } = queryGenerator.updateQuery(
        { tableName: 'myTable', schema: 'mySchema', delimiter: 'custom' },
        { bar: 2 },
        { name: 'foo' },
      );

      expectsql(query, {
        sqlite3:
          'UPDATE `mySchemacustommyTable` SET `bar`=$sequelize_1 WHERE `name` = $sequelize_2',
      });
    });
  }

  if (dialect.supports.returnValues) {
    describe('returning', () => {
      it('returns all columns with returning: true if there are no column definitions', () => {
        const { query, bind } = queryGenerator.updateQuery(
          'myTable',
          { bar: 2 },
          { name: 'foo' },
          { returning: true },
        );

        expectsql(query, {
          default:
            'UPDATE [myTable] SET [bar]=$sequelize_1 WHERE [name] = $sequelize_2 RETURNING *',
          mssql:
            'UPDATE [myTable] SET [bar]=$sequelize_1 OUTPUT INSERTED.* WHERE [name] = $sequelize_2',
        });
        expect(bind).to.deep.eq({ sequelize_1: 2, sequelize_2: 'foo' });
      });

      it('supports an array of column names and col()', () => {
        const { query, bind } = queryGenerator.updateQuery(
          'myTable',
          { bar: 2 },
          { name: 'foo' },
          { returning: ['id', col('bar')] },
        );

        expectsql(query, {
          default:
            'UPDATE [myTable] SET [bar]=$sequelize_1 WHERE [name] = $sequelize_2 RETURNING [id], [bar]',
          mssql:
            'UPDATE [myTable] SET [bar]=$sequelize_1 OUTPUT INSERTED.[id], INSERTED.[bar] WHERE [name] = $sequelize_2',
        });
        expect(bind).to.deep.eq({ sequelize_1: 2, sequelize_2: 'foo' });
      });

      it('supports an array of literals', () => {
        expectsql(
          () =>
            queryGenerator.updateQuery(
              'myTable',
              { bar: 2 },
              { name: 'foo' },
              { returning: ['id', literal('1 AS one')] },
            ).query,
          {
            default:
              'UPDATE [myTable] SET [bar]=$sequelize_1 WHERE [name] = $sequelize_2 RETURNING [id], 1 AS one',
            mssql: new Error(
              'literal() cannot be used in the "returning" option array in mssql. Use col(), or a string instead.',
            ),
          },
        );
      });
    });
  }

  describe('with quoteIdentifiers: false', () => {
    allowDeprecationsInSuite(['SEQUELIZE0023']);

    it('leaves identifiers unquoted on the dialects that support it', () => {
      const { queryGenerator: unquotedQueryGenerator } = createSequelizeInstance({
        quoteIdentifiers: false,
      });

      expectsql(unquotedQueryGenerator.updateQuery('myTable', { bar: 2 }, { name: 'foo' }).query, {
        default: 'UPDATE [myTable] SET [bar]=$sequelize_1 WHERE [name] = $sequelize_2',
        'postgres snowflake oracle':
          'UPDATE myTable SET bar=$sequelize_1 WHERE name = $sequelize_2',
        db2: 'SELECT * FROM FINAL TABLE (UPDATE "myTable" SET "bar"=$sequelize_1 WHERE "name" = $sequelize_2);',
      });

      const result = unquotedQueryGenerator.updateQuery(
        { tableName: 'myTable', schema: 'mySchema' },
        { bar: 2, baz: col('foo') },
        { name: 'foo' },
      );

      expectsql(result, {
        query: {
          default:
            'UPDATE [mySchema].[myTable] SET [bar]=$sequelize_1,[baz]=[foo] WHERE [name] = $sequelize_2',
          sqlite3:
            'UPDATE `mySchema.myTable` SET `bar`=$sequelize_1,`baz`=`foo` WHERE `name` = $sequelize_2',
          'postgres snowflake oracle':
            'UPDATE mySchema.myTable SET bar=$sequelize_1,baz=foo WHERE name = $sequelize_2',
          db2: 'SELECT * FROM FINAL TABLE (UPDATE "mySchema"."myTable" SET "bar"=$sequelize_1,"baz"="foo" WHERE "name" = $sequelize_2);',
        },
        bind: { default: { sequelize_1: 2, sequelize_2: 'foo' } },
      });
    });
  });
});
