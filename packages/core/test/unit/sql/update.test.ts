import { DataTypes, Op, sql } from '@sequelize/core';
import { expectsql, sequelize } from '../../support.js';

const queryGenerator = sequelize.dialect.queryGenerator;

// Notice: [] will be replaced by dialect specific tick/quote character when there is not dialect specific expectation but only a default expectation

describe('QueryGenerator#updateQuery', () => {
  it('supports returning false', () => {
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

    const options = {
      returning: false,
    };
    expectsql(
      queryGenerator.updateQuery(
        User.table,
        { user_name: 'triggertest' },
        { id: 2 },
        options,
        User.getAttributes(),
      ),
      {
        query: {
          db2: 'SELECT * FROM FINAL TABLE (UPDATE "users" SET "user_name"=$sequelize_1 WHERE "id" = $sequelize_2);',
          ibmi: 'UPDATE "users" SET "user_name"=$sequelize_1 WHERE "id" = $sequelize_2',
          default: 'UPDATE [users] SET [user_name]=$sequelize_1 WHERE [id] = $sequelize_2',
        },
        bind: {
          default: { sequelize_1: 'triggertest', sequelize_2: 2 },
        },
      },
    );
  });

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
      queryGenerator.updateQuery(
        User.table,
        { user_name: 'triggertest' },
        { id: 2 },
        options,
        User.getAttributes(),
      ),
      {
        query: {
          ibmi: 'UPDATE "users" SET "user_name"=$sequelize_1 WHERE "id" = $sequelize_2',
          mssql:
            'DECLARE @tmp TABLE ([id] INTEGER,[user_name] NVARCHAR(255)); UPDATE [users] SET [user_name]=$sequelize_1 OUTPUT INSERTED.[id], INSERTED.[user_name] INTO @tmp WHERE [id] = $sequelize_2; SELECT * FROM @tmp',
          sqlite3:
            'UPDATE `users` SET `user_name`=$sequelize_1 WHERE `id` = $sequelize_2 RETURNING `id`, `user_name`',
          postgres:
            'UPDATE "users" SET "user_name"=$sequelize_1 WHERE "id" = $sequelize_2 RETURNING "id", "user_name"',
          db2: 'SELECT * FROM FINAL TABLE (UPDATE "users" SET "user_name"=$sequelize_1 WHERE "id" = $sequelize_2);',
          snowflake: 'UPDATE "users" SET "user_name"=$sequelize_1 WHERE "id" = $sequelize_2',
          oracle: `UPDATE "users" SET "user_name"=$sequelize_1 WHERE "id" = $sequelize_2`,
          default: 'UPDATE `users` SET `user_name`=$sequelize_1 WHERE `id` = $sequelize_2',
        },
        bind: {
          default: { sequelize_1: 'triggertest', sequelize_2: 2 },
        },
      },
    );
  });

  it('works with limit', () => {
    const User = sequelize.define(
      'User',
      {
        username: {
          type: DataTypes.STRING,
        },
        userId: {
          type: DataTypes.INTEGER,
        },
      },
      {
        timestamps: false,
      },
    );

    expectsql(
      queryGenerator.updateQuery(
        User.table,
        { username: 'new.username' },
        { username: 'username' },
        { limit: 1, model: User },
      ),
      {
        query: {
          postgres:
            'UPDATE "Users" SET "username"=$sequelize_1 WHERE "id" IN (SELECT "id" FROM "Users" WHERE "username" = $sequelize_2 ORDER BY "id" LIMIT 1) AND ("username" = $sequelize_2)',
          ibmi: 'UPDATE "Users" SET "username"=$sequelize_1 WHERE "id" IN (SELECT "id" FROM "Users" WHERE "username" = $sequelize_2 ORDER BY "id" FETCH NEXT 1 ROWS ONLY) AND ("username" = $sequelize_2)',
          mssql:
            'UPDATE TOP(1) [Users] SET [username]=$sequelize_1 WHERE [username] = $sequelize_2',
          mariadb:
            'UPDATE `Users` SET `username`=$sequelize_1 WHERE `username` = $sequelize_2 LIMIT 1',
          mysql:
            'UPDATE `Users` SET `username`=$sequelize_1 WHERE `username` = $sequelize_2 LIMIT 1',
          sqlite3:
            'UPDATE `Users` SET `username`=$sequelize_1 WHERE rowid IN (SELECT rowid FROM `Users` WHERE `username` = $sequelize_2 LIMIT 1)',
          db2: 'SELECT * FROM FINAL TABLE (UPDATE (SELECT * FROM "Users" WHERE "username" = $sequelize_2 FETCH NEXT 1 ROWS ONLY) SET "username"=$sequelize_1);',
          snowflake:
            'UPDATE "Users" SET "username"=$sequelize_1 WHERE "username" = $sequelize_2 LIMIT 1',
          oracle: `UPDATE "Users" SET "username"=$sequelize_1 WHERE ("username" = $sequelize_2) AND rownum <= 1`,
        },
        bind: {
          default: { sequelize_1: 'new.username', sequelize_2: 'username' },
        },
      },
    );
  });

  if (sequelize.dialect.name === 'oracle') {
    it('applies the limit to the whole condition if it includes a top-level OR', () => {
      const User = sequelize.define(
        'User',
        {
          username: DataTypes.STRING,
        },
        {
          timestamps: false,
        },
      );

      const { query } = queryGenerator.updateQuery(
        User.table,
        { username: 'new.username' },
        { [Op.or]: [{ username: 'a' }, { username: 'b' }] },
        { limit: 1 },
      );

      expectsql(query, {
        oracle:
          'UPDATE "Users" SET "username"=$sequelize_1 WHERE ("username" = $sequelize_2 OR "username" = $sequelize_3) AND rownum <= 1',
      });
    });
  }

  if (sequelize.dialect.supports.dataTypes.JSON) {
    it('escapes the values interpolated in a literal with the type of the attribute they are written to', () => {
      const User = sequelize.define(
        'user',
        {
          data: DataTypes.JSON,
          meta: DataTypes.JSON,
        },
        {
          timestamps: false,
        },
      );

      expectsql(
        queryGenerator.updateQuery(
          User.table,
          { data: sql`${{ a: 1 }}`, meta: sql`${null}` },
          { id: 2 },
          {},
          User.getAttributes(),
        ),
        {
          query: {
            default:
              'UPDATE [users] SET [data]=$sequelize_1,[meta]=$sequelize_2 WHERE [id] = $sequelize_3',
            mysql:
              'UPDATE `users` SET `data`=CAST($sequelize_1 AS JSON),`meta`=CAST($sequelize_2 AS JSON) WHERE `id` = $sequelize_3',
          },
          bind: {
            default: { sequelize_1: '{"a":1}', sequelize_2: 'null', sequelize_3: 2 },
            oracle: {
              sequelize_1: Buffer.from('{"a":1}'),
              sequelize_2: Buffer.from('null'),
              sequelize_3: 2,
            },
          },
        },
      );
    });
  }
});
