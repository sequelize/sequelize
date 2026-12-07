import { DataTypes, literal } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, expectsql, sequelize } from '../../support';

const dialectName = sequelize.dialect.name;

describe('QueryInterface#upsert', () => {
  if (!sequelize.dialect.supports.upserts) {
    return;
  }

  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'User',
      {
        firstName: DataTypes.STRING,
      },
      { timestamps: false },
    );

    return { User };
  });

  afterEach(() => {
    sinon.restore();
  });

  // you'll find more replacement tests in query-generator tests
  it('does not parse replacements outside of raw sql', async () => {
    // For oracle the datatype validation for id fails. Oracle uses Where clause which does the type validation.
    if (dialectName === 'oracle') {
      return;
    }

    const { User } = vars;
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.upsert(
      User.tableName,
      { firstName: ':name' },
      { firstName: ':name' },
      { id: ':id' },
      {
        model: User,
        replacements: {
          name: 'Zoe',
          data: 'abc',
        },
      },
    );

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default:
        'INSERT INTO [Users] ([firstName]) VALUES ($sequelize_1) ON CONFLICT ([id]) DO UPDATE SET [firstName]=EXCLUDED.[firstName];',
      'mariadb mysql':
        'INSERT INTO `Users` (`firstName`) VALUES ($sequelize_1) ON DUPLICATE KEY UPDATE `firstName`=$sequelize_1;',
      mssql: `
      MERGE INTO [Users] WITH(HOLDLOCK)
        AS [Users_target]
      USING (VALUES(N':name')) AS [Users_source]([firstName])
      ON [Users_target].[id] = [Users_source].[id]
      WHEN MATCHED THEN
        UPDATE SET [Users_target].[firstName] = N':name'
      WHEN NOT MATCHED THEN
        INSERT ([firstName]) VALUES(N':name') OUTPUT $action, INSERTED.*;
    `,
      db2: `
      MERGE INTO "Users"
        AS "Users_target"
      USING (VALUES(':name')) AS "Users_source"("firstName")
      ON "Users_target"."id" = "Users_source"."id"
      WHEN MATCHED THEN
        UPDATE SET "Users_target"."firstName" = ':name'
      WHEN NOT MATCHED THEN
        INSERT ("firstName") VALUES(':name');
    `,
    });

    if (dialectName === 'mssql' || dialectName === 'db2') {
      expect(firstCall.args[1]?.bind).to.be.undefined;
    } else {
      expect(firstCall.args[1]?.bind).to.deep.eq({
        sequelize_1: ':name',
      });
    }
  });

  // https://github.com/sequelize/sequelize/issues/13545
  it('uses a unique index whose fields are objects as the conflict target', async () => {
    const Page = sequelize.define(
      'Page',
      {
        connId: DataTypes.STRING,
        pageId: DataTypes.STRING,
        name: DataTypes.STRING,
      },
      {
        timestamps: false,
        indexes: [
          {
            unique: true,
            fields: [{ name: 'connId' }, { name: 'pageId', order: 'DESC' }],
          },
          {
            name: 'pages_lower_name',
            unique: true,
            fields: [sequelize.fn('lower', sequelize.col('name'))],
          },
        ],
      },
    );

    const stub = sinon.stub(sequelize, 'queryRaw');
    const values = { connId: 'a', pageId: 'p', name: 'x' };

    await sequelize.queryInterface.upsert(
      Page.tableName,
      values,
      values,
      // Model.upsert passes the primary key, which is null when the user did not provide it
      { id: null },
      { model: Page },
    );

    expect(stub.callCount).to.eq(1);
    expectsql(stub.getCall(0).args[0], {
      default:
        'INSERT INTO [Pages] ([connId],[pageId],[name]) VALUES ($sequelize_1,$sequelize_2,$sequelize_3) ON CONFLICT ([connId],[pageId]) DO UPDATE SET [connId]=EXCLUDED.[connId],[pageId]=EXCLUDED.[pageId],[name]=EXCLUDED.[name];',
      'mariadb mysql':
        'INSERT INTO `Pages` (`connId`,`pageId`,`name`) VALUES ($sequelize_1,$sequelize_2,$sequelize_3) ON DUPLICATE KEY UPDATE `connId`=$sequelize_1,`pageId`=$sequelize_2,`name`=$sequelize_3;',
      mssql: `
      MERGE INTO [Pages] WITH(HOLDLOCK) AS [Pages_target]
      USING (VALUES(N'a', N'p', N'x')) AS [Pages_source]([connId], [pageId], [name])
      ON [Pages_target].[connId] = [Pages_source].[connId] AND [Pages_target].[pageId] = [Pages_source].[pageId]
      WHEN MATCHED THEN
        UPDATE SET [Pages_target].[connId] = N'a', [Pages_target].[pageId] = N'p', [Pages_target].[name] = N'x'
      WHEN NOT MATCHED THEN
        INSERT ([connId], [pageId], [name]) VALUES(N'a', N'p', N'x') OUTPUT $action, INSERTED.*;
    `,
      db2: `
      MERGE INTO "Pages" AS "Pages_target"
      USING (VALUES('a', 'p', 'x')) AS "Pages_source"("connId", "pageId", "name")
      ON "Pages_target"."connId" = "Pages_source"."connId" AND "Pages_target"."pageId" = "Pages_source"."pageId"
      WHEN MATCHED THEN
        UPDATE SET "Pages_target"."connId" = 'a', "Pages_target"."pageId" = 'p', "Pages_target"."name" = 'x'
      WHEN NOT MATCHED THEN
        INSERT ("connId", "pageId", "name") VALUES('a', 'p', 'x');
    `,
      oracle: `
      DECLARE BEGIN
        UPDATE "Pages" SET "connId"=$sequelize_1,"pageId"=$sequelize_2,"name"=$sequelize_3
        WHERE "connId" = $sequelize_4 AND "pageId" = $sequelize_5;
        IF ( SQL%ROWCOUNT = 0 ) THEN
          INSERT INTO "Pages" ("connId","pageId","name") VALUES ($sequelize_6,$sequelize_7,$sequelize_8);
          :isUpdate := 0;
        ELSE
          :isUpdate := 1;
        END IF;
      END;
    `,
    });
  });

  it('throws if a bind parameter name starts with the reserved "sequelize_" prefix', async () => {
    const { User } = vars;
    sinon.stub(sequelize, 'queryRaw');

    await expect(
      sequelize.queryInterface.upsert(
        User.tableName,
        { firstName: literal('$sequelize_test') },
        { firstName: ':name' },
        { id: ':id' },
        {
          model: User,
          bind: {
            sequelize_test: 'test',
          },
        },
      ),
    ).to.be.rejectedWith(
      'Bind parameters cannot start with "sequelize_", these bind parameters are reserved by Sequelize.',
    );
  });

  it('merges user-provided bind parameters with sequelize-generated bind parameters (object bind)', async () => {
    if (sequelize.dialect.supports.returnIntoValues) {
      return;
    }

    const { User } = vars;
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.upsert(
      User.tableName,
      {
        firstName: literal('$firstName'),
        lastName: 'Doe',
      },
      {},
      // TODO: weird mssql/db2 specific behavior that should be unified
      dialectName === 'mssql' || dialectName === 'db2' ? { id: 1 } : {},
      {
        model: User,
        bind: {
          firstName: 'John',
        },
      },
    );

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default:
        'INSERT INTO [Users] ([firstName],[lastName]) VALUES ($firstName,$sequelize_1) ON CONFLICT ([id]) DO NOTHING;',
      'mariadb mysql':
        'INSERT INTO `Users` (`firstName`,`lastName`) VALUES ($firstName,$sequelize_1) ON DUPLICATE KEY UPDATE `id`=`id`;',
      mssql: `
      MERGE INTO [Users] WITH(HOLDLOCK) AS [Users_target]
      USING (VALUES($firstName, N'Doe')) AS [Users_source]([firstName], [lastName])
      ON [Users_target].[id] = [Users_source].[id]
      WHEN NOT MATCHED THEN
        INSERT ([firstName], [lastName]) VALUES($firstName, N'Doe')
      OUTPUT $action, INSERTED.*;
    `,
      db2: `
      MERGE INTO "Users" AS "Users_target"
      USING (VALUES($firstName, 'Doe')) AS "Users_source"("firstName", "lastName")
      ON "Users_target"."id" = "Users_source"."id"
      WHEN NOT MATCHED THEN
        INSERT ("firstName", "lastName") VALUES($firstName, 'Doe');
    `,
    });

    if (dialectName === 'mssql' || dialectName === 'db2') {
      expect(firstCall.args[1]?.bind).to.deep.eq({
        firstName: 'John',
      });
    } else {
      expect(firstCall.args[1]?.bind).to.deep.eq({
        firstName: 'John',
        sequelize_1: 'Doe',
      });
    }
  });

  it('merges user-provided bind parameters with sequelize-generated bind parameters (array bind)', async () => {
    if (sequelize.dialect.supports.returnIntoValues) {
      return;
    }

    const { User } = vars;
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.upsert(
      User.tableName,
      {
        firstName: literal('$1'),
        lastName: 'Doe',
      },
      {},
      // TODO: weird mssql/db2 specific behavior that should be unified
      dialectName === 'mssql' || dialectName === 'db2' ? { id: 1 } : {},
      {
        model: User,
        bind: ['John'],
      },
    );

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default:
        'INSERT INTO [Users] ([firstName],[lastName]) VALUES ($1,$sequelize_1) ON CONFLICT ([id]) DO NOTHING;',
      'mariadb mysql':
        'INSERT INTO `Users` (`firstName`,`lastName`) VALUES ($1,$sequelize_1) ON DUPLICATE KEY UPDATE `id`=`id`;',
      mssql: `
      MERGE INTO [Users] WITH(HOLDLOCK) AS [Users_target]
      USING (VALUES($1, N'Doe')) AS [Users_source]([firstName], [lastName])
      ON [Users_target].[id] = [Users_source].[id]
      WHEN NOT MATCHED THEN
        INSERT ([firstName], [lastName]) VALUES($1, N'Doe')
      OUTPUT $action, INSERTED.*;
    `,
      db2: `
      MERGE INTO "Users" AS "Users_target"
      USING (VALUES($1, 'Doe')) AS "Users_source"("firstName", "lastName")
      ON "Users_target"."id" = "Users_source"."id"
      WHEN NOT MATCHED THEN
        INSERT ("firstName", "lastName") VALUES($1, 'Doe');
    `,
    });

    // mssql does not generate any bind parameter
    if (dialectName === 'mssql' || dialectName === 'db2') {
      expect(firstCall.args[1]?.bind).to.deep.eq(['John']);
    } else {
      expect(firstCall.args[1]?.bind).to.deep.eq({
        1: 'John',
        sequelize_1: 'Doe',
      });
    }
  });

  it('binds parameters if they are literals', async () => {
    const { User } = vars;
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.upsert(
      User.tableName,
      {
        firstName: 'Jonh',
        counter: literal('`counter` + 1'),
      },
      {
        counter: literal('`counter` + 1'),
      },
      // TODO: weird mssql/db2 specific behavior that should be unified
      dialectName === 'mssql' || dialectName === 'db2' ? { id: 1 } : {},
      {
        model: User,
      },
    );

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default:
        'INSERT INTO `Users` (`firstName`,`counter`) VALUES ($sequelize_1,`counter` + 1) ON DUPLICATE KEY UPDATE `counter`=`counter` + 1;',
      postgres:
        'INSERT INTO "Users" ("firstName","counter") VALUES ($sequelize_1,`counter` + 1) ON CONFLICT ("id") DO UPDATE SET "counter"=EXCLUDED."counter";',
      mssql: `
        MERGE INTO [Users] WITH(HOLDLOCK) AS [Users_target]
        USING (VALUES(N'Jonh', \`counter\` + 1)) AS [Users_source]([firstName], [counter])
        ON [Users_target].[id] = [Users_source].[id] WHEN MATCHED THEN UPDATE SET [Users_target].[counter] = \`counter\` + 1
        WHEN NOT MATCHED THEN INSERT ([firstName], [counter]) VALUES(N'Jonh', \`counter\` + 1) OUTPUT $action, INSERTED.*;
        `,
      sqlite3:
        'INSERT INTO `Users` (`firstName`,`counter`) VALUES ($sequelize_1,`counter` + 1) ON CONFLICT (`id`) DO UPDATE SET `counter`=EXCLUDED.`counter`;',
      db2: `
        MERGE INTO "Users" AS "Users_target"
        USING (VALUES('Jonh', \`counter\` + 1)) AS "Users_source"("firstName", "counter")
        ON "Users_target"."id" = "Users_source"."id" WHEN MATCHED THEN UPDATE SET "Users_target"."counter" = \`counter\` + 1
        WHEN NOT MATCHED THEN INSERT ("firstName", "counter") VALUES('Jonh', \`counter\` + 1);
        `,
      oracle: `DECLARE BEGIN UPDATE "Users" SET "counter"=\`counter\` + 1; IF (SQL%ROWCOUNT = 0) THEN INSERT INTO "Users" ("firstName","counter") VALUES ($sequelize_1,\`counter\` + 1); :isUpdate := 0; ELSE :isUpdate := 1; END IF; END;`,
    });
  });
});
