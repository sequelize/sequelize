import { DataTypes } from '@sequelize/core';
import sinon from 'sinon';
import { beforeAll2, expectsql, getTestDialect, sequelize } from '../../support.js';

describe('QueryInterface#changeColumn', () => {
  if (getTestDialect() === 'sqlite3') {
    return;
  }

  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'users',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
        level_id: {
          type: DataTypes.INTEGER,
        },
      },
      { timestamps: false },
    );

    const stub = sinon.stub(sequelize, 'queryRaw').resolvesArg(0);

    return { User, stub };
  });

  beforeEach(() => {
    vars.stub.resetHistory();
  });

  after(() => {
    vars.stub.restore();
  });

  it('properly generate alter queries', async () => {
    const { User } = vars;

    await sequelize.queryInterface.changeColumn(User.table, 'level_id', {
      type: DataTypes.FLOAT,
      allowNull: false,
    });

    expectsql(vars.stub.lastCall.args[0], {
      ibmi: 'ALTER TABLE "users" ALTER COLUMN "level_id" SET DATA TYPE REAL ALTER COLUMN "level_id" SET NOT NULL',
      mssql: 'ALTER TABLE [users] ALTER COLUMN [level_id] REAL NOT NULL;',
      db2: 'ALTER TABLE "users" ALTER COLUMN "level_id" SET DATA TYPE REAL ALTER COLUMN "level_id" SET NOT NULL;',
      mariadb: 'ALTER TABLE `users` CHANGE `level_id` `level_id` FLOAT NOT NULL;',
      mysql: 'ALTER TABLE `users` CHANGE `level_id` `level_id` FLOAT NOT NULL;',
      postgres:
        'ALTER TABLE "users" ALTER COLUMN "level_id" SET NOT NULL;ALTER TABLE "users" ALTER COLUMN "level_id" DROP DEFAULT;ALTER TABLE "users" ALTER COLUMN "level_id" TYPE REAL;',
      snowflake:
        'ALTER TABLE "users" ALTER COLUMN "level_id" SET NOT NULL;ALTER TABLE "users" ALTER COLUMN "level_id" DROP DEFAULT;ALTER TABLE "users" ALTER COLUMN "level_id" TYPE FLOAT;',
      oracle: `DECLARE CONS_NAME VARCHAR2(200); BEGIN BEGIN EXECUTE IMMEDIATE 'ALTER TABLE "users" MODIFY "level_id" BINARY_FLOAT NOT NULL'; EXCEPTION WHEN OTHERS THEN IF SQLCODE = -1442 OR SQLCODE = -1451 THEN EXECUTE IMMEDIATE 'ALTER TABLE "users" MODIFY "level_id" BINARY_FLOAT '; ELSE RAISE; END IF; END; END;`,
    });
  });

  it('properly generates alter queries for enums with a default value', async () => {
    const { User } = vars;

    await sequelize.queryInterface.changeColumn(User.table, 'level_id', {
      type: DataTypes.ENUM(['pending', 'complete']),
      defaultValue: 'pending',
    });

    // TODO: mssql rejects DEFAULT and CHECK in ALTER COLUMN. See https://github.com/sequelize/sequelize/issues/14294
    expectsql(vars.stub.lastCall.args[0], {
      ibmi: 'ALTER TABLE "users" ALTER COLUMN "level_id" SET DATA TYPE VARCHAR(255) ADD CHECK ("level_id" IN(\'pending\', \'complete\')) DEFAULT \'pending\'',
      mssql:
        "ALTER TABLE [users] ALTER COLUMN [level_id] NVARCHAR(255) DEFAULT N'pending' CHECK ([level_id] IN(N'pending', N'complete'));",
      db2: 'ALTER TABLE "users" ALTER COLUMN "level_id" SET DATA TYPE VARCHAR(255) CHECK ("level_id" IN(\'pending\', \'complete\')) DEFAULT \'pending\';',
      mariadb:
        "ALTER TABLE `users` CHANGE `level_id` `level_id` ENUM('pending', 'complete') DEFAULT 'pending';",
      mysql:
        "ALTER TABLE `users` CHANGE `level_id` `level_id` ENUM('pending', 'complete') DEFAULT 'pending';",
      postgres:
        'ALTER TABLE "users" ALTER COLUMN "level_id" DROP NOT NULL;ALTER TABLE "users" ALTER COLUMN "level_id" DROP DEFAULT;DO \'BEGIN CREATE TYPE "public"."enum_users_level_id" AS ENUM(\'\'pending\'\', \'\'complete\'\'); EXCEPTION WHEN duplicate_object THEN null; END\';ALTER TABLE "users" ALTER COLUMN "level_id" TYPE "public"."enum_users_level_id" USING ("level_id"::"public"."enum_users_level_id");ALTER TABLE "users" ALTER COLUMN "level_id" SET DEFAULT \'pending\';',
      snowflake:
        'ALTER TABLE "users" ALTER COLUMN "level_id" DROP NOT NULL;ALTER TABLE "users" ALTER COLUMN "level_id" SET DEFAULT \'pending\';ALTER TABLE "users" ALTER COLUMN "level_id" TYPE VARCHAR(255);',
      oracle: `DECLARE CONS_NAME VARCHAR2(200); BEGIN BEGIN EXECUTE IMMEDIATE 'ALTER TABLE "users" MODIFY "level_id" VARCHAR2(512) DEFAULT ''pending'' CHECK ("level_id" IN(''pending'', ''complete''))'; EXCEPTION WHEN OTHERS THEN IF SQLCODE = -1442 OR SQLCODE = -1451 THEN EXECUTE IMMEDIATE 'ALTER TABLE "users" MODIFY "level_id" VARCHAR2(512) DEFAULT ''pending'' CHECK ("level_id" IN(''pending'', ''complete''))'; ELSE RAISE; END IF; END; END;`,
    });
  });

  // Regression test for https://github.com/sequelize/sequelize/issues/17544
  it("does not treat an ENUM value containing 'REFERENCES' as a foreign key", async () => {
    if (!['mysql', 'mariadb'].includes(sequelize.dialect.name)) {
      return;
    }

    const { User } = vars;

    await sequelize.queryInterface.changeColumn(User.table, 'level_id', {
      type: DataTypes.ENUM('PREFERENCES'),
    });

    expectsql(vars.stub.lastCall.args[0], {
      'mysql mariadb': "ALTER TABLE `users` CHANGE `level_id` `level_id` ENUM('PREFERENCES');",
    });
  });

  it("does not treat an ENUM value that is exactly 'REFERENCES' as a foreign key", async () => {
    if (!['mysql', 'mariadb'].includes(sequelize.dialect.name)) {
      return;
    }

    const { User } = vars;

    await sequelize.queryInterface.changeColumn(User.table, 'level_id', {
      type: DataTypes.ENUM('REFERENCES'),
    });

    expectsql(vars.stub.lastCall.args[0], {
      'mysql mariadb': "ALTER TABLE `users` CHANGE `level_id` `level_id` ENUM('REFERENCES');",
    });
  });

  it('uses the column name when it differs from the attribute name', async () => {
    const { User } = vars;

    await sequelize.queryInterface.changeColumn(User.table, 'levelId', {
      type: DataTypes.FLOAT,
      allowNull: false,
      field: 'level_id',
    });

    expectsql(vars.stub.lastCall.args[0], {
      ibmi: 'ALTER TABLE "users" ALTER COLUMN "level_id" SET DATA TYPE REAL ALTER COLUMN "level_id" SET NOT NULL',
      mssql: 'ALTER TABLE [users] ALTER COLUMN [level_id] REAL NOT NULL;',
      db2: 'ALTER TABLE "users" ALTER COLUMN "level_id" SET DATA TYPE REAL ALTER COLUMN "level_id" SET NOT NULL;',
      mariadb: 'ALTER TABLE `users` CHANGE `level_id` `level_id` FLOAT NOT NULL;',
      mysql: 'ALTER TABLE `users` CHANGE `level_id` `level_id` FLOAT NOT NULL;',
      postgres:
        'ALTER TABLE "users" ALTER COLUMN "level_id" SET NOT NULL;ALTER TABLE "users" ALTER COLUMN "level_id" DROP DEFAULT;ALTER TABLE "users" ALTER COLUMN "level_id" TYPE REAL;',
      snowflake:
        'ALTER TABLE "users" ALTER COLUMN "level_id" SET NOT NULL;ALTER TABLE "users" ALTER COLUMN "level_id" DROP DEFAULT;ALTER TABLE "users" ALTER COLUMN "level_id" TYPE FLOAT;',
      oracle: `DECLARE CONS_NAME VARCHAR2(200); BEGIN BEGIN EXECUTE IMMEDIATE 'ALTER TABLE "users" MODIFY "level_id" BINARY_FLOAT NOT NULL'; EXCEPTION WHEN OTHERS THEN IF SQLCODE = -1442 OR SQLCODE = -1451 THEN EXECUTE IMMEDIATE 'ALTER TABLE "users" MODIFY "level_id" BINARY_FLOAT '; ELSE RAISE; END IF; END; END;`,
    });
  });

  it('escapes the column name', async () => {
    const { User } = vars;

    await sequelize.queryInterface.changeColumn(User.table, 'my\'`"]Column', {
      type: DataTypes.FLOAT,
      allowNull: false,
    });

    expectsql(vars.stub.lastCall.args[0], {
      ibmi: `ALTER TABLE "users" ALTER COLUMN "my'\`""]Column" SET DATA TYPE REAL ALTER COLUMN "my'\`""]Column" SET NOT NULL`,
      mssql: `ALTER TABLE [users] ALTER COLUMN [my'\`"]]Column] REAL NOT NULL;`,
      db2: `ALTER TABLE "users" ALTER COLUMN "my'\`""]Column" SET DATA TYPE REAL ALTER COLUMN "my'\`""]Column" SET NOT NULL;`,
      'mariadb mysql':
        'ALTER TABLE `users` CHANGE `my\'``"]Column` `my\'``"]Column` FLOAT NOT NULL;',
      postgres: `ALTER TABLE "users" ALTER COLUMN "my'\`""]Column" SET NOT NULL;ALTER TABLE "users" ALTER COLUMN "my'\`""]Column" DROP DEFAULT;ALTER TABLE "users" ALTER COLUMN "my'\`""]Column" TYPE REAL;`,
      snowflake: `ALTER TABLE "users" ALTER COLUMN "my'\`""]Column" SET NOT NULL;ALTER TABLE "users" ALTER COLUMN "my'\`""]Column" DROP DEFAULT;ALTER TABLE "users" ALTER COLUMN "my'\`""]Column" TYPE FLOAT;`,
      oracle: `DECLARE CONS_NAME VARCHAR2(200); BEGIN BEGIN EXECUTE IMMEDIATE 'ALTER TABLE "users" MODIFY "my''\`""]Column" BINARY_FLOAT NOT NULL'; EXCEPTION WHEN OTHERS THEN IF SQLCODE = -1442 OR SQLCODE = -1451 THEN EXECUTE IMMEDIATE 'ALTER TABLE "users" MODIFY "my''\`""]Column" BINARY_FLOAT '; ELSE RAISE; END IF; END; END;`,
    });
  });

  it('properly generate alter queries for foreign keys', async () => {
    const { User } = vars;

    await sequelize.queryInterface.changeColumn(User.table, 'level_id', {
      type: DataTypes.INTEGER,
      references: {
        table: 'level',
        key: 'id',
      },
      // @ts-expect-error -- lowercase referential actions work, but are not typed. See https://github.com/sequelize/sequelize/issues/18567
      onUpdate: 'cascade',
      // @ts-expect-error -- lowercase referential actions work, but are not typed. See https://github.com/sequelize/sequelize/issues/18567
      onDelete: 'cascade',
    });

    expectsql(vars.stub.lastCall.args[0], {
      ibmi: 'ALTER TABLE "users" ADD CONSTRAINT "level_id" FOREIGN KEY ("level_id") REFERENCES "level" ("id") ON DELETE CASCADE',
      mssql:
        'ALTER TABLE [users] ADD FOREIGN KEY ([level_id]) REFERENCES [level] ([id]) ON DELETE CASCADE;',
      db2: 'ALTER TABLE "users" ADD CONSTRAINT "level_id_foreign_idx" FOREIGN KEY ("level_id") REFERENCES "level" ("id") ON DELETE CASCADE;',
      mariadb:
        'ALTER TABLE `users` ADD FOREIGN KEY (`level_id`) REFERENCES `level` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;',
      mysql:
        'ALTER TABLE `users` ADD FOREIGN KEY (`level_id`) REFERENCES `level` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;',
      postgres:
        'ALTER TABLE "users"  ADD FOREIGN KEY ("level_id") REFERENCES "level" ("id") ON DELETE CASCADE ON UPDATE CASCADE;',
      snowflake:
        'ALTER TABLE "users"  ADD FOREIGN KEY ("level_id") REFERENCES "level" ("id") ON DELETE CASCADE ON UPDATE CASCADE;',
      oracle: `DECLARE CONS_NAME VARCHAR2(200); BEGIN BEGIN SELECT constraint_name INTO cons_name
        FROM
          (SELECT DISTINCT cc.owner, cc.table_name, cc.constraint_name, cc.column_name AS cons_columns FROM all_cons_columns cc, all_constraints c WHERE cc.owner = c.owner AND cc.table_name = c.table_name AND cc.constraint_name = c.constraint_name AND c.constraint_type = 'R' GROUP BY cc.owner, cc.table_name, cc.constraint_name, cc.column_name)
          WHERE owner = '${sequelize.dialect.getDefaultSchema()}' AND table_name = 'users' AND cons_columns = 'level_id' ;
          EXCEPTION WHEN NO_DATA_FOUND THEN CONS_NAME := NULL; END; IF CONS_NAME IS NOT NULL THEN EXECUTE IMMEDIATE 'ALTER TABLE "users" DROP CONSTRAINT "'||CONS_NAME||'"'; END IF; 
          EXECUTE IMMEDIATE 'ALTER TABLE "users" ADD FOREIGN KEY ("level_id") REFERENCES "level" ("id") ON DELETE CASCADE'; END;`,
    });
  });
});
