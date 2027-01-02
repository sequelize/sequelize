import { DataTypes, literal } from '@sequelize/core';
import { beforeAll2, expectsql, getTestDialect, sequelize } from '../../support.js';

const dialect = getTestDialect();

describe('QueryGenerator#bulkInsertQuery', () => {
  const queryGenerator = sequelize.queryGenerator;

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

  it('parses named replacements in literals', async () => {
    // The Oracle dialect doesn't support replacements for bulkInsert
    if (dialect === 'oracle') {
      return;
    }

    const { User } = vars;

    const sql = queryGenerator.bulkInsertQuery(
      User.table,
      [
        {
          firstName: literal(':injection'),
        },
      ],
      {
        replacements: {
          injection: 'a string',
        },
      },
    );

    expectsql(sql, {
      default: `INSERT INTO [Users] ([firstName]) VALUES ('a string');`,
      mssql: `INSERT INTO [Users] ([firstName]) VALUES (N'a string');`,
      // TODO: ibmi should be the same as `default`, since the 'returning' option is not specified
      ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("firstName") VALUES ('a string'))`,
    });
  });

  it('escapes the values of auto-increment attributes', () => {
    const { User } = vars;

    expectsql(
      () =>
        queryGenerator.bulkInsertQuery(
          User.table,
          [
            { id: 5, firstName: 'a' },
            { id: null, firstName: 'b' },
          ],
          {},
          User.getAttributes(),
        ),
      {
        default: `INSERT INTO [Users] ([id],[firstName]) VALUES (5,'a'),(NULL,'b');`,
        'postgres db2': `INSERT INTO "Users" ("id","firstName") VALUES (5,'a'),(DEFAULT,'b');`,
        ibmi: `SELECT * FROM FINAL TABLE (INSERT INTO "Users" ("id","firstName") VALUES (5,'a'),(DEFAULT,'b'))`,
        mssql: `SET IDENTITY_INSERT [Users] ON; INSERT INTO [Users] ([id],[firstName]) VALUES (5,N'a'),(NULL,N'b'); SET IDENTITY_INSERT [Users] OFF;`,
        oracle: new Error(
          'For an auto-increment column either all row must be null or non-null, a mix of null and non-null is not allowed!',
        ),
      },
    );
  });

  it('does not inline invalid values of auto-increment attributes', () => {
    const { User } = vars;

    expectsql(
      () =>
        queryGenerator.bulkInsertQuery(
          User.table,
          [{ id: '1),(DEFAULT', firstName: 'a' }],
          {},
          User.getAttributes(),
        ),
      {
        default: new Error(`'1),(DEFAULT' is not a valid integer`),
      },
    );
  });

  it('inserts the default value of auto-increment attributes set to null', () => {
    const { AutoIncrementModel } = vars;

    const sql = queryGenerator.bulkInsertQuery(
      AutoIncrementModel.table,
      [{ id: null }, { id: null }],
      {},
      AutoIncrementModel.fieldRawAttributesMap,
    );

    expectsql(sql, {
      default: 'INSERT INTO [AutoIncrementModels] ([id]) VALUES (NULL),(NULL);',
      'postgres db2': 'INSERT INTO "AutoIncrementModels" ("id") VALUES (DEFAULT),(DEFAULT);',
      mssql:
        'INSERT INTO [AutoIncrementModels] DEFAULT VALUES;INSERT INTO [AutoIncrementModels] DEFAULT VALUES;',
      oracle: 'INSERT INTO "AutoIncrementModels" ("id") VALUES (DEFAULT) RETURNING "id" INTO :1',
      ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "AutoIncrementModels" ("id") VALUES (DEFAULT),(DEFAULT))',
    });
  });

  it('inserts the default value of auto-increment attributes set to null with returning', () => {
    const { AutoIncrementModel } = vars;

    const sql = queryGenerator.bulkInsertQuery(
      AutoIncrementModel.table,
      [{ id: null }, { id: null }],
      { returning: true },
      AutoIncrementModel.fieldRawAttributesMap,
    );

    expectsql(sql, {
      default: 'INSERT INTO [AutoIncrementModels] ([id]) VALUES (NULL),(NULL);',
      postgres:
        'INSERT INTO "AutoIncrementModels" ("id") VALUES (DEFAULT),(DEFAULT) RETURNING "id", "day";',
      sqlite3:
        'INSERT INTO `AutoIncrementModels` (`id`) VALUES (NULL),(NULL) RETURNING `id`, `day`;',
      mssql:
        'INSERT INTO [AutoIncrementModels] OUTPUT INSERTED.[id], INSERTED.[day] DEFAULT VALUES;INSERT INTO [AutoIncrementModels] OUTPUT INSERTED.[id], INSERTED.[day] DEFAULT VALUES;',
      oracle: 'INSERT INTO "AutoIncrementModels" ("id") VALUES (DEFAULT) RETURNING "id" INTO :1',
      db2: 'SELECT * FROM FINAL TABLE (INSERT INTO "AutoIncrementModels" ("id") VALUES (DEFAULT),(DEFAULT));',
      ibmi: 'SELECT * FROM FINAL TABLE (INSERT INTO "AutoIncrementModels" ("id") VALUES (DEFAULT),(DEFAULT))',
    });
  });

  if (sequelize.dialect.supports.inserts.updateOnDuplicate) {
    it('does not update auto-increment attributes if a record has no value for them', () => {
      const { User } = vars;

      const sql = queryGenerator.bulkInsertQuery(
        User.table,
        [{ id: 5, firstName: 'a' }, { firstName: 'b' }],
        { updateOnDuplicate: ['id', 'firstName'], upsertKeys: ['firstName'] },
        User.getAttributes(),
      );

      expectsql(sql, {
        default: `INSERT INTO [Users] ([id],[firstName]) VALUES (5,'a'),(NULL,'b') ON DUPLICATE KEY UPDATE [id]=[Users].[id],[firstName]=VALUES([firstName]);`,
        postgres: `INSERT INTO "Users" ("id","firstName") VALUES (5,'a'),(DEFAULT,'b') ON CONFLICT ("firstName") DO UPDATE SET "id"="Users"."id","firstName"=EXCLUDED."firstName";`,
        sqlite3:
          "INSERT INTO `Users` (`id`,`firstName`) VALUES (5,'a'),(NULL,'b') ON CONFLICT (`firstName`) DO UPDATE SET `id`=`Users`.`id`,`firstName`=EXCLUDED.`firstName`;",
      });
    });

    it('updates auto-increment attributes if every record has a value for them', () => {
      const { User } = vars;

      const sql = queryGenerator.bulkInsertQuery(
        User.table,
        [
          { id: 5, firstName: 'a' },
          { id: 0, firstName: 'b' },
        ],
        { updateOnDuplicate: ['id'], upsertKeys: ['firstName'] },
        User.getAttributes(),
      );

      expectsql(sql, {
        default: `INSERT INTO [Users] ([id],[firstName]) VALUES (5,'a'),(0,'b') ON DUPLICATE KEY UPDATE [id]=VALUES([id]);`,
        'postgres sqlite3': `INSERT INTO [Users] ([id],[firstName]) VALUES (5,'a'),(0,'b') ON CONFLICT ([firstName]) DO UPDATE SET [id]=EXCLUDED.[id];`,
      });
    });
  }
});
