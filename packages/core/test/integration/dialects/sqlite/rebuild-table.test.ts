import type { QueryRawOptions, Sequelize } from '@sequelize/core';
import { DataTypes, QueryTypes, TransactionType } from '@sequelize/core';
import type { SqliteDialect } from '@sequelize/sqlite3';
import { expect } from 'chai';
import { beforeEach2, createSingleTestSequelizeInstance, getTestDialect } from '../../support.js';

if (getTestDialect() === 'sqlite3') {
  type Operation = (sequelize: Sequelize, options?: QueryRawOptions) => Promise<void>;

  const operations: Record<string, Operation> = {
    changeColumn: async ({ queryInterface }, options) =>
      queryInterface.changeColumn('levels', 'name', { type: DataTypes.TEXT }, options),
    removeColumn: async ({ queryInterface }, options) =>
      queryInterface.removeColumn('levels', 'name', options),
    renameColumn: async ({ queryInterface }, options) =>
      queryInterface.renameColumn('levels', 'name', 'title', options),
    addConstraint: async ({ queryInterface }, options) =>
      queryInterface.addConstraint('levels', {
        ...options,
        type: 'UNIQUE',
        name: 'unique_name',
        fields: ['name'],
      }),
    removeConstraint: async ({ queryInterface }, options) =>
      queryInterface.removeConstraint('levels', 'positive_id', options),
  };

  const ERROR = 'Cannot rebuild table `levels` in a transaction while foreign keys are on';

  describe('[SQLITE Specific] rebuilding a table in a transaction', () => {
    const vars = beforeEach2(async () => {
      const sequelize = createSingleTestSequelizeInstance<SqliteDialect>({
        storage: ':memory:',
        pool: { max: 1, idle: Infinity, maxUses: Infinity },
        disableClsTransactions: false,
      });

      await sequelize.query(
        'CREATE TABLE `levels` (`id` INTEGER PRIMARY KEY, `name` VARCHAR(255), `parentId` INTEGER, CONSTRAINT `positive_id` CHECK (`id` > 0))',
      );
      await sequelize.query("INSERT INTO `levels` VALUES (1, 'L1', NULL), (2, 'L2', 1)");

      return { sequelize };
    });

    async function createUsers(reference: string, levelId: number | null = 1) {
      await vars.sequelize.query(
        `CREATE TABLE \`users\` (\`id\` INTEGER PRIMARY KEY, \`levelId\` INTEGER DEFAULT 2 REFERENCES ${reference})`,
      );
      await vars.sequelize.query(`INSERT INTO \`users\` VALUES (1, ${levelId})`);
    }

    async function getDatabase() {
      const tables = await vars.sequelize.query<{ name: string; type: string; sql: string }>(
        'SELECT name, type, sql FROM sqlite_master ORDER BY name',
        { type: QueryTypes.SELECT },
      );
      const rows: Record<string, unknown> = {};
      for (const { name, type } of tables) {
        if (type === 'table') {
          // eslint-disable-next-line no-await-in-loop
          rows[name] = await vars.sequelize.query(`SELECT * FROM \`${name}\``, {
            type: QueryTypes.SELECT,
          });
        }
      }

      return { tables, rows };
    }

    for (const [name, rebuild] of Object.entries(operations)) {
      describe(name, () => {
        for (const action of ['CASCADE', 'SET NULL', 'SET DEFAULT']) {
          it(`changes nothing if ON DELETE ${action} would change other rows`, async () => {
            await createUsers(`\`levels\` (\`id\`) ON DELETE ${action}`);
            const before = await getDatabase();

            const transaction = await vars.sequelize.startUnmanagedTransaction();
            try {
              await expect(rebuild(vars.sequelize, { transaction })).to.be.rejectedWith(
                `${ERROR}, as SQLite would delete or change the rows that reference it in: users.`,
              );
            } finally {
              await transaction.commit();
            }

            await vars.sequelize.transaction(async () => {
              await expect(rebuild(vars.sequelize)).to.be.rejectedWith(ERROR);
            });

            expect(await getDatabase()).to.deep.equal(before);
          });
        }

        for (const action of ['RESTRICT', 'NO ACTION']) {
          it(`changes nothing if other rows reference the table with ON DELETE ${action}`, async () => {
            await createUsers(`\`levels\` (\`id\`) ON DELETE ${action}`);
            const before = await getDatabase();

            await vars.sequelize.transaction(async () => {
              await expect(rebuild(vars.sequelize)).to.be.rejectedWith(
                'FOREIGN KEY constraint failed',
              );
            });

            expect(await getDatabase()).to.deep.equal(before);
          });
        }

        it('rebuilds the table if no row references it', async () => {
          await createUsers('`levels` (`id`) ON DELETE CASCADE', null);

          await vars.sequelize.transaction(async () => rebuild(vars.sequelize));

          const { rows } = await getDatabase();
          expect(rows.levels).to.have.length(2);
          expect(rows.users).to.deep.equal([{ id: 1, levelId: null }]);
        });

        it('rebuilds the table if foreign keys are off', async () => {
          await createUsers('`levels` (`id`) ON DELETE CASCADE');

          await vars.sequelize.query('PRAGMA foreign_keys = OFF');
          try {
            await vars.sequelize.transaction(async () => rebuild(vars.sequelize));
          } finally {
            await vars.sequelize.query('PRAGMA foreign_keys = ON');
          }

          const { rows } = await getDatabase();
          expect(rows.levels).to.have.length(2);
          expect(rows.users).to.deep.equal([{ id: 1, levelId: 1 }]);
        });
      });
    }

    it('changes nothing if renameColumn starts the transaction', async () => {
      await createUsers('`levels` (`id`) ON DELETE CASCADE');
      const before = await getDatabase();

      await expect(operations.renameColumn(vars.sequelize)).to.be.rejectedWith(ERROR);

      expect(await getDatabase()).to.deep.equal(before);
    });

    for (const name of ['addConstraint', 'removeConstraint']) {
      it(`supports immediate transactions and the connection option in ${name}`, async () => {
        await createUsers('`levels` (`id`) ON DELETE CASCADE');
        const before = await getDatabase();

        await vars.sequelize.withConnection(async connection => {
          await expect(operations[name](vars.sequelize, { connection })).to.be.rejectedWith(ERROR);
        });
        expect(await getDatabase()).to.deep.equal(before);

        await vars.sequelize.query('DELETE FROM `users`');
        await vars.sequelize.transaction({ type: TransactionType.IMMEDIATE }, async () =>
          operations[name](vars.sequelize),
        );
      });
    }

    it('finds references to an implicit or composite key', async () => {
      await createUsers('`LEVELS` ON DELETE CASCADE');
      await vars.sequelize.query('CREATE UNIQUE INDEX `levels_key` ON `levels` (`id`, `name`)');
      await vars.sequelize.query(
        'CREATE TABLE `scores` (`levelId` INTEGER, `levelName` TEXT, FOREIGN KEY (`levelId`, `levelName`) REFERENCES `levels` (`id`, `name`) ON DELETE SET NULL)',
      );
      await vars.sequelize.query("INSERT INTO `scores` VALUES (1, 'L1')");

      await expect(
        vars.sequelize.transaction(async () => operations.changeColumn(vars.sequelize)),
      ).to.be.rejectedWith('in: scores, users.');
    });

    it('supports tables with a schema', async () => {
      await vars.sequelize.query(
        'CREATE TABLE `app.levels` (`id` INTEGER PRIMARY KEY, `name` TEXT)',
      );
      await vars.sequelize.query('INSERT INTO `app.levels` VALUES (1, NULL)');
      await createUsers('`app.levels` (`id`) ON DELETE CASCADE');

      await expect(
        vars.sequelize.transaction(async () =>
          vars.sequelize.queryInterface.changeColumn(
            { tableName: 'levels', schema: 'app' },
            'name',
            DataTypes.STRING,
          ),
        ),
      ).to.be.rejectedWith('Cannot rebuild table `app.levels` in a transaction');
      await vars.sequelize.transaction(async () => operations.changeColumn(vars.sequelize));
    });

    it('changes nothing if the table would reference itself', async () => {
      const before = await getDatabase();

      await vars.sequelize.transaction(async () => {
        await expect(
          vars.sequelize.queryInterface.changeColumn('levels', 'parentId', {
            type: DataTypes.INTEGER,
            references: { table: 'levels', key: 'id' },
            onDelete: 'CASCADE',
          }),
        ).to.be.rejectedWith('in: levels.');
        await expect(
          vars.sequelize.queryInterface.addConstraint('levels', {
            type: 'FOREIGN KEY',
            fields: ['parentId'],
            references: { table: 'levels', field: 'id' },
            onDelete: 'SET NULL',
          }),
        ).to.be.rejectedWith('in: levels.');
      });

      expect(await getDatabase()).to.deep.equal(before);
    });

    it('removes a foreign key that references the same table', async () => {
      await vars.sequelize.queryInterface.changeColumn('levels', 'parentId', {
        type: DataTypes.INTEGER,
        references: { table: 'levels', key: 'id' },
        onDelete: 'CASCADE',
      });

      await vars.sequelize.transaction(async () =>
        vars.sequelize.queryInterface.removeColumn('levels', 'parentId'),
      );

      const { rows } = await getDatabase();
      expect(rows.levels).to.deep.equal([
        { id: 1, name: 'L1' },
        { id: 2, name: 'L2' },
      ]);
    });

    it('does not change referencing rows when syncing with the alter option', async () => {
      const Level = vars.sequelize.define('Level', {}, { tableName: 'synced_levels' });
      const User = vars.sequelize.define('User', {}, { tableName: 'synced_users' });
      Level.hasMany(User, { foreignKey: 'levelId' });
      await vars.sequelize.sync();
      const level = await Level.create();
      await User.create({ levelId: level.get('id') });
      const before = await getDatabase();

      await expect(
        vars.sequelize.transaction(async () => vars.sequelize.sync({ alter: true })),
      ).to.be.rejectedWith('Cannot rebuild table `synced_levels` in a transaction');

      expect(await getDatabase()).to.deep.equal(before);
    });
  });
}
