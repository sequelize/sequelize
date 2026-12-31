import type { BoundQuery, WhereOptions } from '@sequelize/core';
import { DataTypes, Op, ParameterStyle } from '@sequelize/core';
import { expect } from 'chai';
import { createSequelizeInstance, expectsql, sequelize } from '../../support.js';

const queryGenerator = sequelize.dialect.queryGenerator;
const dialect = sequelize.dialect;

// Notice: [] will be replaced by dialect specific tick/quote character when there is not dialect specific expectation but only a default expectation

describe('QueryGenerator#insertQuery', () => {
  it('with temp table for trigger', () => {
    const User = sequelize.define(
      'user',
      {
        username: {
          type: DataTypes.STRING,
          field: 'user_name',
        },
      },
      {
        timestamps: false,
        hasTrigger: true,
      },
    );

    const options = {
      returning: true,
      hasTrigger: true,
    };
    expectsql(
      queryGenerator.insertQuery(
        User.table,
        { user_name: 'triggertest' },
        User.getAttributes(),
        options,
      ),
      {
        query: {
          ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "users" ("user_name") VALUES ($sequelize_1))',
          mssql:
            'DECLARE @tmp TABLE ([id] INTEGER,[user_name] NVARCHAR(255)); INSERT INTO [users] ([user_name]) OUTPUT INSERTED.[id], INSERTED.[user_name] INTO @tmp VALUES ($sequelize_1); SELECT * FROM @tmp;',
          sqlite3:
            'INSERT INTO `users` (`user_name`) VALUES ($sequelize_1) RETURNING `id`, `user_name`;',
          postgres:
            'INSERT INTO "users" ("user_name") VALUES ($sequelize_1) RETURNING "id", "user_name";',
          db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "users" ("user_name") VALUES ($sequelize_1));',
          snowflake: 'INSERT INTO "users" ("user_name") VALUES ($sequelize_1);',
          oracle: `INSERT INTO "users" ("user_name") VALUES ($sequelize_1) RETURNING "id", "user_name" INTO :2,:3;`,
          default: 'INSERT INTO `users` (`user_name`) VALUES ($sequelize_1);',
        },
        bind: { default: { sequelize_1: 'triggertest' } },
      },
    );
  });

  it('allow insert primary key with 0', () => {
    const M = sequelize.define('m', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
    });

    expectsql(queryGenerator.insertQuery(M.table, { id: 0 }, M.getAttributes()), {
      query: {
        mssql:
          'SET IDENTITY_INSERT [ms] ON; INSERT INTO [ms] ([id]) VALUES ($sequelize_1); SET IDENTITY_INSERT [ms] OFF;',
        db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "ms" ("id") VALUES ($sequelize_1));',
        ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "ms" ("id") VALUES ($sequelize_1))',
        postgres: 'INSERT INTO "ms" ("id") VALUES ($sequelize_1);',
        snowflake: 'INSERT INTO "ms" ("id") VALUES ($sequelize_1);',
        oracle: `INSERT INTO "ms" ("id") VALUES ($sequelize_1);`,
        default: 'INSERT INTO `ms` (`id`) VALUES ($sequelize_1);',
      },
      bind: { default: { sequelize_1: 0 } },
    });
  });

  it(
    sequelize.dialect.supports.inserts.onConflictWhere
      ? 'adds conflictWhere clause to generated queries'
      : 'throws error if conflictWhere is provided',
    () => {
      const User = sequelize.define(
        'user',
        {
          username: {
            type: DataTypes.STRING,
            field: 'user_name',
            primaryKey: true,
          },
          password: {
            type: DataTypes.STRING,
            field: 'pass_word',
          },
          createdAt: {
            type: DataTypes.DATE,
            field: 'created_at',
          },
          updatedAt: {
            type: DataTypes.DATE,
            field: 'updated_at',
          },
        },
        {
          timestamps: true,
        },
      );

      const upsertKeys = ['user_name'];

      let result: string | Error;

      try {
        result = queryGenerator.insertQuery(
          User.table,
          { user_name: 'testuser', pass_word: '12345' },
          User.fieldRawAttributesMap,
          {
            updateOnDuplicate: ['user_name', 'pass_word', 'updated_at'],
            conflictWhere: {
              user_name: 'test where value',
            },
            upsertKeys,
          },
        ).query;
      } catch (error) {
        result = error as Error;
      }

      expectsql(result, {
        default: new Error('missing dialect support for conflictWhere option'),
        'postgres sqlite3': `INSERT INTO [users] ([user_name],[pass_word]) VALUES ($sequelize_1,$sequelize_2) ON CONFLICT ([user_name]) WHERE [user_name] = 'test where value' DO UPDATE SET [user_name]=EXCLUDED.[user_name],[pass_word]=EXCLUDED.[pass_word],[updated_at]=EXCLUDED.[updated_at];`,
      });
    },
  );

  describe('conflictWhere', () => {
    const insert = (conflictWhere: WhereOptions) =>
      queryGenerator.insertQuery('users', { id: 1 }, undefined, {
        updateOnDuplicate: ['id'],
        upsertKeys: ['id'],
        conflictWhere,
      }).query;

    it('supports a where that only contains operators', () => {
      expectsql(() => insert({ [Op.or]: [{ a: 1 }, { b: 2 }] }), {
        default: new Error('missing dialect support for conflictWhere option'),
        'postgres sqlite3': `INSERT INTO [users] ([id]) VALUES ($sequelize_1) ON CONFLICT ([id]) WHERE [a] = 1 OR [b] = 2 DO UPDATE SET [id]=EXCLUDED.[id];`,
      });
    });

    it('ignores an empty where', () => {
      expect(insert({})).not.to.include('WHERE');
    });
  });
});

describe('QueryGenerator#insertQuery with dates', () => {
  if (!dialect.supports.globalTimeZoneConfig) {
    it('rejects specifying the global timezone option', () => {
      expect(() => createSequelizeInstance({ timezone: 'CET' })).to.throw(
        'Setting a custom timezone is not supported',
      );
    });
  } else {
    it('supports the global timezone option', () => {
      const timezoneSequelize = createSequelizeInstance({
        timezone: 'CET',
      });

      const User = timezoneSequelize.define(
        'user',
        {
          date: {
            type: DataTypes.DATE(3),
          },
        },
        {
          timestamps: false,
        },
      );

      expectsql(
        timezoneSequelize.dialect.queryGenerator.insertQuery(
          User.table,
          { date: new Date(Date.UTC(2015, 0, 20)) },
          User.getAttributes(),
          {},
        ),
        {
          query: {
            default: 'INSERT INTO [users] ([date]) VALUES ($sequelize_1);',
            oracle: `INSERT INTO "users" ("date") VALUES (:1);`,
          },
          bind: {
            // these dialects change the DB-side timezone, and the input doesn't specify the timezone offset, so we have to offset the value ourselves
            // because it will be interpreted as CET by the dialect.
            mysql: { sequelize_1: '2015-01-20 01:00:00.000' },
            mariadb: { sequelize_1: '2015-01-20 01:00:00.000' },
            // These dialects do specify the offset, so they can use whichever offset they want.
            postgres: { sequelize_1: '2015-01-20 01:00:00.000 +01:00' },
            snowflake: { sequelize_1: '2015-01-20 01:00:00.000 +01:00' },
            oracle: {
              sequelize_1: {
                type: 'DB_TYPE_TIMESTAMP_LTZ',
                val: new Date(Date.UTC(2015, 0, 20)),
              },
            },
          },
        },
      );
    });
  }

  it('formats the date correctly when inserting', () => {
    const User = sequelize.define(
      'user',
      {
        date: {
          type: DataTypes.DATE(3),
        },
      },
      {
        timestamps: false,
      },
    );

    expectsql(
      sequelize.dialect.queryGenerator.insertQuery(
        User.table,
        { date: new Date(Date.UTC(2015, 0, 20)) },
        User.getAttributes(),
        {},
      ),
      {
        query: {
          ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "users" ("date") VALUES ($sequelize_1))',
          postgres: 'INSERT INTO "users" ("date") VALUES ($sequelize_1);',
          db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "users" ("date") VALUES ($sequelize_1));',
          snowflake: 'INSERT INTO "users" ("date") VALUES ($sequelize_1);',
          mssql: 'INSERT INTO [users] ([date]) VALUES ($sequelize_1);',
          oracle: `INSERT INTO "users" ("date") VALUES ($sequelize_1);`,
          default: 'INSERT INTO `users` (`date`) VALUES ($sequelize_1);',
        },
        bind: {
          ibmi: { sequelize_1: '2015-01-20 00:00:00.000' },
          db2: { sequelize_1: '2015-01-20 00:00:00.000' },
          snowflake: { sequelize_1: '2015-01-20 00:00:00.000 +00:00' },
          mysql: { sequelize_1: '2015-01-20 00:00:00.000' },
          mariadb: { sequelize_1: '2015-01-20 00:00:00.000' },
          sqlite3: { sequelize_1: '2015-01-20 00:00:00.000 +00:00' },
          mssql: { sequelize_1: '2015-01-20 00:00:00.000 +00:00' },
          postgres: { sequelize_1: '2015-01-20 00:00:00.000 +00:00' },
          oracle: {
            sequelize_1: {
              type: 'DB_TYPE_TIMESTAMP_LTZ',
              val: new Date(Date.UTC(2015, 0, 20)),
            },
          },
        },
      },
    );
  });

  it('formats date correctly when sub-second precision is explicitly specified', () => {
    const User = sequelize.define(
      'user',
      {
        date: {
          type: DataTypes.DATE(3),
        },
      },
      {
        timestamps: false,
      },
    );

    expectsql(
      sequelize.dialect.queryGenerator.insertQuery(
        User.table,
        { date: new Date(Date.UTC(2015, 0, 20, 1, 2, 3, 89)) },
        User.getAttributes(),
        {},
      ),
      {
        query: {
          ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "users" ("date") VALUES ($sequelize_1))',
          postgres: 'INSERT INTO "users" ("date") VALUES ($sequelize_1);',
          db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "users" ("date") VALUES ($sequelize_1));',
          snowflake: 'INSERT INTO "users" ("date") VALUES ($sequelize_1);',
          mssql: 'INSERT INTO [users] ([date]) VALUES ($sequelize_1);',
          oracle: `INSERT INTO "users" ("date") VALUES ($sequelize_1);`,
          default: 'INSERT INTO `users` (`date`) VALUES ($sequelize_1);',
        },
        bind: {
          ibmi: { sequelize_1: '2015-01-20 01:02:03.089' },
          db2: { sequelize_1: '2015-01-20 01:02:03.089' },
          snowflake: { sequelize_1: '2015-01-20 01:02:03.089 +00:00' },
          mariadb: { sequelize_1: '2015-01-20 01:02:03.089' },
          mysql: { sequelize_1: '2015-01-20 01:02:03.089' },
          sqlite3: { sequelize_1: '2015-01-20 01:02:03.089 +00:00' },
          postgres: { sequelize_1: '2015-01-20 01:02:03.089 +00:00' },
          mssql: { sequelize_1: '2015-01-20 01:02:03.089 +00:00' },
          oracle: {
            sequelize_1: {
              type: 'DB_TYPE_TIMESTAMP_LTZ',
              val: new Date(Date.UTC(2015, 0, 20, 1, 2, 3, 89)),
            },
          },
        },
      },
    );
  });
});

describe('QueryGenerator#insertQuery with strings', () => {
  it('formats null characters correctly when inserting', () => {
    const User = sequelize.define(
      'user',
      {
        username: {
          type: DataTypes.STRING,
          field: 'user_name',
        },
      },
      {
        timestamps: false,
      },
    );

    expectsql(
      queryGenerator.insertQuery(User.table, { user_name: 'null\0test' }, User.getAttributes()),
      {
        query: {
          ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "users" ("user_name") VALUES ($sequelize_1))',
          postgres: 'INSERT INTO "users" ("user_name") VALUES ($sequelize_1);',
          db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "users" ("user_name") VALUES ($sequelize_1));',
          snowflake: 'INSERT INTO "users" ("user_name") VALUES ($sequelize_1);',
          mssql: 'INSERT INTO [users] ([user_name]) VALUES ($sequelize_1);',
          oracle: `INSERT INTO "users" ("user_name") VALUES ($sequelize_1);`,
          default: 'INSERT INTO `users` (`user_name`) VALUES ($sequelize_1);',
        },
        bind: {
          postgres: { sequelize_1: 'null\u0000test' },
          default: { sequelize_1: 'null\0test' },
        },
      },
    );
  });
});

describe('QueryGenerator#bulkInsertQuery', () => {
  it('bulk create with onDuplicateKeyUpdate', () => {
    const User = sequelize.define(
      'user',
      {
        username: {
          type: DataTypes.STRING,
          field: 'user_name',
          primaryKey: true,
        },
        password: {
          type: DataTypes.STRING,
          field: 'pass_word',
        },
        // @ts-expect-error -- timestamp attributes don't need a type, but the typings require one. See https://github.com/sequelize/sequelize/issues/18567
        createdAt: {
          field: 'created_at',
        },
        // @ts-expect-error -- timestamp attributes don't need a type, but the typings require one. See https://github.com/sequelize/sequelize/issues/18567
        updatedAt: {
          field: 'updated_at',
        },
      },
      {
        timestamps: true,
      },
    );

    // mapping primary keys to their "field" override values
    const primaryKeys = User.primaryKeyAttributes.map(
      attr => User.getAttributes()[attr].field || attr,
    );

    expectsql(
      queryGenerator.bulkInsertQuery(
        User.table,
        [{ user_name: 'testuser', pass_word: '12345' }],
        {
          updateOnDuplicate: ['user_name', 'pass_word', 'updated_at'],
          upsertKeys: primaryKeys,
          parameterStyle: ParameterStyle.BIND,
        },
        User.fieldRawAttributesMap,
      ),
      {
        query: {
          default: "INSERT INTO `users` (`user_name`,`pass_word`) VALUES ('testuser','12345');",
          ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "users" ("user_name","pass_word") VALUES ($sequelize_1,$sequelize_2))',
          'snowflake db2':
            'INSERT INTO "users" ("user_name","pass_word") VALUES ($sequelize_1,$sequelize_2);',
          postgres:
            'INSERT INTO "users" ("user_name","pass_word") VALUES ($sequelize_1,$sequelize_2) ON CONFLICT ("user_name") DO UPDATE SET "user_name"=EXCLUDED."user_name","pass_word"=EXCLUDED."pass_word","updated_at"=EXCLUDED."updated_at";',
          mssql: "INSERT INTO [users] ([user_name],[pass_word]) VALUES (N'testuser',N'12345');",
          mariadb:
            'INSERT INTO `users` (`user_name`,`pass_word`) VALUES ($sequelize_1,$sequelize_2) ON DUPLICATE KEY UPDATE `user_name`=VALUES(`user_name`),`pass_word`=VALUES(`pass_word`),`updated_at`=VALUES(`updated_at`);',
          mysql:
            'INSERT INTO `users` (`user_name`,`pass_word`) VALUES ($sequelize_1,$sequelize_2) ON DUPLICATE KEY UPDATE `user_name`=VALUES(`user_name`),`pass_word`=VALUES(`pass_word`),`updated_at`=VALUES(`updated_at`);',
          sqlite3:
            'INSERT INTO `users` (`user_name`,`pass_word`) VALUES ($sequelize_1,$sequelize_2) ON CONFLICT (`user_name`) DO UPDATE SET `user_name`=EXCLUDED.`user_name`,`pass_word`=EXCLUDED.`pass_word`,`updated_at`=EXCLUDED.`updated_at`;',
          oracle: `INSERT INTO "users" ("user_name","pass_word") VALUES (:1,:2)`,
        },
        bind: {
          mssql: undefined,
          oracle: [['testuser', '12345']],
          default: { sequelize_1: 'testuser', sequelize_2: '12345' },
        },
      },
    );
  });

  (dialect.name !== 'oracle' ? it : it.skip)('allow bulk insert primary key with 0', () => {
    const M = sequelize.define('m', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
    });

    expectsql(
      queryGenerator.bulkInsertQuery(
        M.table,
        [{ id: 0 }, { id: null }],
        {},
        M.fieldRawAttributesMap,
      ),
      {
        query: {
          mssql:
            'SET IDENTITY_INSERT [ms] ON; INSERT INTO [ms] DEFAULT VALUES;INSERT INTO [ms] ([id]) VALUES (0),(NULL); SET IDENTITY_INSERT [ms] OFF;',
          mysql: 'INSERT INTO `ms` (`id`) VALUES (0),(NULL);',
          mariadb: 'INSERT INTO `ms` (`id`) VALUES (0),(NULL);',
          'postgres db2': 'INSERT INTO "ms" ("id") VALUES (0),(DEFAULT);',
          ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "ms" ("id") VALUES (0),(DEFAULT))',
          snowflake: 'INSERT INTO "ms" ("id") VALUES (0),(NULL);',
          sqlite3: 'INSERT INTO `ms` (`id`) VALUES (0),(NULL);',
          default: 'INSERT INTO `ms` (`id`) VALUES ($sequelize_1),($sequelize_2);',
        },
        bind: { default: undefined },
      },
    );
  });

  if (sequelize.dialect.supports.inserts.updateOnDuplicate) {
    it('correctly generates SQL for conflictWhere', () => {
      const User = sequelize.define(
        'user',
        {
          username: {
            type: DataTypes.STRING,
            field: 'user_name',
            primaryKey: true,
          },
          password: {
            type: DataTypes.STRING,
            field: 'pass_word',
          },
          createdAt: {
            type: DataTypes.DATE,
            field: 'created_at',
          },
          updatedAt: {
            type: DataTypes.DATE,
            field: 'updated_at',
          },
          deletedAt: {
            type: DataTypes.DATE,
            field: 'deleted_at',
          },
        },
        {
          timestamps: true,
        },
      );

      // mapping primary keys to their "field" override values
      const primaryKeys = User.primaryKeyAttributes.map(
        attr => User.getAttributes()[attr].field || attr,
      );

      let result: BoundQuery | Error;

      try {
        result = queryGenerator.bulkInsertQuery(
          User.table,
          [{ user_name: 'testuser', pass_word: '12345' }],
          {
            updateOnDuplicate: ['user_name', 'pass_word', 'updated_at'],
            upsertKeys: primaryKeys,
            conflictWhere: { deleted_at: null },
            parameterStyle: ParameterStyle.BIND,
          },
          User.fieldRawAttributesMap,
        );
      } catch (error) {
        result = error as Error;
      }

      expectsql(result, {
        query: {
          default: new Error(`conflictWhere not supported for dialect ${dialect.name}`),
          'postgres sqlite3':
            'INSERT INTO [users] ([user_name],[pass_word]) VALUES ($sequelize_1,$sequelize_2) ON CONFLICT ([user_name]) WHERE [deleted_at] IS NULL DO UPDATE SET [user_name]=EXCLUDED.[user_name],[pass_word]=EXCLUDED.[pass_word],[updated_at]=EXCLUDED.[updated_at];',
        },
        bind: {
          postgres: {
            sequelize_1: 'testuser',
            sequelize_2: '12345',
          },
          sqlite3: {
            sequelize_1: 'testuser',
            sequelize_2: '12345',
          },
          default: undefined,
        },
      });
    });

    it('does not bind conflictWhere values, even with parameterStyle BIND', () => {
      const User = sequelize.define(
        'user',
        {
          username: {
            type: DataTypes.STRING,
            field: 'user_name',
            primaryKey: true,
          },
          status: DataTypes.STRING,
        },
        { timestamps: false },
      );

      let result: BoundQuery | Error;

      try {
        result = queryGenerator.bulkInsertQuery(
          User.table,
          [{ user_name: 'testuser', status: 'active' }],
          {
            updateOnDuplicate: ['status'],
            upsertKeys: ['user_name'],
            conflictWhere: { status: 'active' },
            parameterStyle: ParameterStyle.BIND,
          },
          User.fieldRawAttributesMap,
        );
      } catch (error) {
        result = error as Error;
      }

      expectsql(result, {
        query: {
          default: new Error(`conflictWhere not supported for dialect ${dialect.name}`),
          'postgres sqlite3': `INSERT INTO [users] ([user_name],[status]) VALUES ($sequelize_1,$sequelize_2) ON CONFLICT ([user_name]) WHERE [status] = 'active' DO UPDATE SET [status]=EXCLUDED.[status];`,
        },
        bind: {
          postgres: {
            sequelize_1: 'testuser',
            sequelize_2: 'active',
          },
          sqlite3: {
            sequelize_1: 'testuser',
            sequelize_2: 'active',
          },
          default: undefined,
        },
      });
    });
  }
});
