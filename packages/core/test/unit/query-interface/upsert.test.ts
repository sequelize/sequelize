import { DataTypes, literal } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, expectsql, sequelize } from '../../support.js';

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

  it('uses the column names of a unique index whose attributes are renamed', async () => {
    const Person = sequelize.define(
      'Person',
      {
        systemId: { type: DataTypes.INTEGER, columnName: 'system_id' },
        system: DataTypes.STRING,
        externalId: { type: DataTypes.INTEGER, columnName: 'external_id' },
      },
      {
        timestamps: false,
        indexes: [
          { unique: true, fields: [{ name: 'system_id' }, { name: 'system' }] },
          { unique: true, fields: ['external_id'] },
        ],
      },
    );

    const stub = sinon.stub(sequelize, 'queryRaw');
    const values = { system_id: 1, system: 's' };

    await sequelize.queryInterface.upsert(
      Person.tableName,
      values,
      values,
      { id: null },
      { model: Person },
    );

    expect(stub.callCount).to.eq(1);
    expectsql(stub.getCall(0).args[0], {
      default:
        'INSERT INTO [People] ([system_id],[system]) VALUES ($sequelize_1,$sequelize_2) ON CONFLICT ([system_id],[system]) DO UPDATE SET [system_id]=EXCLUDED.[system_id],[system]=EXCLUDED.[system];',
      'mariadb mysql':
        'INSERT INTO `People` (`system_id`,`system`) VALUES ($sequelize_1,$sequelize_2) ON DUPLICATE KEY UPDATE `system_id`=$sequelize_1,`system`=$sequelize_2;',
      mssql: `
      MERGE INTO [People] WITH(HOLDLOCK) AS [People_target]
      USING (VALUES(1, N's')) AS [People_source]([system_id], [system])
      ON [People_target].[system_id] = [People_source].[system_id] AND [People_target].[system] = [People_source].[system]
      WHEN MATCHED THEN
        UPDATE SET [People_target].[system_id] = 1, [People_target].[system] = N's'
      WHEN NOT MATCHED THEN
        INSERT ([system_id], [system]) VALUES(1, N's') OUTPUT $action, INSERTED.*;
    `,
      db2: `
      MERGE INTO "People" AS "People_target"
      USING (VALUES(1, 's')) AS "People_source"("system_id", "system")
      ON "People_target"."system_id" = "People_source"."system_id" AND "People_target"."system" = "People_source"."system"
      WHEN MATCHED THEN
        UPDATE SET "People_target"."system_id" = 1, "People_target"."system" = 's'
      WHEN NOT MATCHED THEN
        INSERT ("system_id", "system") VALUES(1, 's');
    `,
      oracle: `
      DECLARE BEGIN
        UPDATE "People" SET "system_id"=$sequelize_1,"system"=$sequelize_2
        WHERE "system_id" = $sequelize_3 AND "system" = $sequelize_4;
        IF ( SQL%ROWCOUNT = 0 ) THEN
          INSERT INTO "People" ("system_id","system") VALUES ($sequelize_5,$sequelize_6);
          :isUpdate := 0;
        ELSE
          :isUpdate := 1;
        END IF;
      END;
    `,
    });
  });

  if (sequelize.dialect.supports.inserts.onConflictWhere) {
    it('only uses a partial unique index as the conflict target if conflictWhere is specified', async () => {
      const Account = sequelize.define(
        'Account',
        { email: DataTypes.STRING, active: DataTypes.BOOLEAN },
        {
          timestamps: false,
          indexes: [{ unique: true, fields: [{ name: 'email' }], where: { active: true } }],
        },
      );

      const stub = sinon.stub(sequelize, 'queryRaw').resolves([{}] as any);

      await Account.upsert({ email: 'a' }, { returning: false });
      await Account.upsert({ email: 'a' }, { returning: false, conflictWhere: { active: true } });

      expect(stub.callCount).to.eq(2);
      expectsql(stub.getCall(0).args[0], {
        default:
          'INSERT INTO [Accounts] ([email]) VALUES ($sequelize_1) ON CONFLICT ([id]) DO UPDATE SET [email]=EXCLUDED.[email];',
      });
      expectsql(stub.getCall(1).args[0], {
        default:
          'INSERT INTO [Accounts] ([email]) VALUES ($sequelize_1) ON CONFLICT ([email]) WHERE [active] = true DO UPDATE SET [email]=EXCLUDED.[email];',
        sqlite3:
          'INSERT INTO `Accounts` (`email`) VALUES ($sequelize_1) ON CONFLICT (`email`) WHERE `active` = 1 DO UPDATE SET `email`=EXCLUDED.`email`;',
      });
    });
  }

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
      oracle: `BEGIN INSERT INTO "Users" ("firstName","counter") VALUES ($sequelize_1,\`counter\` + 1); :isUpdate := 0; END;`,
    });
  });

  it('uses the unique key as the upsert condition when no primary key is provided', async () => {
    const Member = sequelize.define(
      'Member',
      {
        name: {
          type: DataTypes.STRING,
          unique: true,
        },
        city: DataTypes.STRING,
      },
      { timestamps: false },
    );
    const stub = sinon.stub(sequelize, 'queryRaw');

    await sequelize.queryInterface.upsert(
      Member.tableName,
      { name: 'january', city: 'Amsterdam' },
      { name: 'january', city: 'Amsterdam' },
      {},
      { model: Member },
    );

    expect(stub.callCount).to.eq(1);
    expectsql(stub.getCall(0).args[0], {
      'postgres sqlite3':
        'INSERT INTO [Members] ([name],[city]) VALUES ($sequelize_1,$sequelize_2) ON CONFLICT ([name]) DO UPDATE SET [name]=EXCLUDED.[name],[city]=EXCLUDED.[city];',
      'mariadb mysql':
        'INSERT INTO `Members` (`name`,`city`) VALUES ($sequelize_1,$sequelize_2) ON DUPLICATE KEY UPDATE `name`=$sequelize_1,`city`=$sequelize_2;',
      mssql: `
        MERGE INTO [Members] WITH(HOLDLOCK) AS [Members_target]
        USING (VALUES(N'january', N'Amsterdam')) AS [Members_source]([name], [city])
        ON [Members_target].[name] = [Members_source].[name]
        WHEN MATCHED THEN UPDATE SET [Members_target].[name] = N'january', [Members_target].[city] = N'Amsterdam'
        WHEN NOT MATCHED THEN INSERT ([name], [city]) VALUES(N'january', N'Amsterdam') OUTPUT $action, INSERTED.*;
      `,
      db2: `
        MERGE INTO "Members" AS "Members_target"
        USING (VALUES('january', 'Amsterdam')) AS "Members_source"("name", "city")
        ON "Members_target"."name" = "Members_source"."name"
        WHEN MATCHED THEN UPDATE SET "Members_target"."name" = 'january', "Members_target"."city" = 'Amsterdam'
        WHEN NOT MATCHED THEN INSERT ("name", "city") VALUES('january', 'Amsterdam');
      `,
      oracle: `
        DECLARE BEGIN UPDATE "Members" SET "name"=$sequelize_1,"city"=$sequelize_2 WHERE "name" = $sequelize_3;
        IF (SQL%ROWCOUNT = 0) THEN INSERT INTO "Members" ("name","city") VALUES ($sequelize_4,$sequelize_5);
        :isUpdate := 0; ELSE :isUpdate := 1; END IF; END;
      `,
    });
  });

  if (sequelize.dialect.supports.inserts.conflictFields) {
    it('uses conflictFields as the upsert condition', async () => {
      const Membership = sequelize.define(
        'Membership',
        {
          userId: DataTypes.INTEGER,
          groupId: DataTypes.INTEGER,
          role: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const stub = sinon.stub(sequelize, 'queryRaw');
      const options = { model: Membership, conflictFields: ['userId', 'groupId'] };

      await sequelize.queryInterface.upsert(
        Membership.tableName,
        { userId: 1, groupId: 2, role: 'admin' },
        { userId: 1, groupId: 2, role: 'admin' },
        {},
        options,
      );

      expect(stub.callCount).to.eq(1);
      expectsql(stub.getCall(0).args[0], {
        'postgres sqlite3':
          'INSERT INTO [Memberships] ([userId],[groupId],[role]) VALUES ($sequelize_1,$sequelize_2,$sequelize_3) ON CONFLICT ([userId],[groupId]) DO UPDATE SET [userId]=EXCLUDED.[userId],[groupId]=EXCLUDED.[groupId],[role]=EXCLUDED.[role];',
        oracle: `
          DECLARE BEGIN UPDATE "Memberships" SET "userId"=$sequelize_1,"groupId"=$sequelize_2,"role"=$sequelize_3
          WHERE "userId" = $sequelize_4 AND "groupId" = $sequelize_5;
          IF (SQL%ROWCOUNT > 1) THEN RAISE TOO_MANY_ROWS; END IF;
          IF (SQL%ROWCOUNT = 0) THEN INSERT INTO "Memberships" ("userId","groupId","role") VALUES ($sequelize_6,$sequelize_7,$sequelize_8);
          :isUpdate := 0; ELSE :isUpdate := 1; END IF; END;
        `,
      });
    });
  }

  if (sequelize.dialect.supports.returnValues || sequelize.dialect.supports.returnIntoValues) {
    it('returns the upserted row when returning is set', async () => {
      const Member = sequelize.define(
        'Member',
        {
          name: {
            type: DataTypes.STRING,
            unique: true,
          },
        },
        { timestamps: false },
      );
      const stub = sinon.stub(sequelize, 'queryRaw');
      const options = { model: Member, returning: true };

      await sequelize.queryInterface.upsert(
        Member.tableName,
        { name: 'january' },
        { name: 'january' },
        {},
        options,
      );

      expect(stub.callCount).to.eq(1);
      expectsql(stub.getCall(0).args[0], {
        'postgres sqlite3':
          'INSERT INTO [Members] ([name]) VALUES ($sequelize_1) ON CONFLICT ([name]) DO UPDATE SET [name]=EXCLUDED.[name] RETURNING [id], [name];',
        mssql: `
          MERGE INTO [Members] WITH(HOLDLOCK) AS [Members_target]
          USING (VALUES(N'january')) AS [Members_source]([name])
          ON [Members_target].[name] = [Members_source].[name]
          WHEN MATCHED THEN UPDATE SET [Members_target].[name] = N'january'
          WHEN NOT MATCHED THEN INSERT ([name]) VALUES(N'january') OUTPUT $action, INSERTED.*;
        `,
        oracle: `
          DECLARE sequelize_returned_1 "Members"."id"%TYPE; sequelize_returned_2 "Members"."name"%TYPE;
          BEGIN UPDATE "Members" SET "name"=$sequelize_1 WHERE "name" = $sequelize_2
          RETURNING "id", "name" INTO sequelize_returned_1,sequelize_returned_2;
          IF (SQL%ROWCOUNT = 0) THEN INSERT INTO "Members" ("name") VALUES ($sequelize_3) RETURNING "id", "name" INTO :4,:5;
          :isUpdate := 0; ELSE :4 := sequelize_returned_1; :5 := sequelize_returned_2; :isUpdate := 1; END IF; END;
        `,
      });
    });
  }
});
