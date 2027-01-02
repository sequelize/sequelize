import type {
  CreationOptional,
  ForeignKey,
  InferAttributes,
  InferCreationAttributes,
  Model,
  NonAttribute,
  Sequelize,
} from '@sequelize/core';
import { DatabaseError, DataTypes } from '@sequelize/core';
import type { PostgresDialect } from '@sequelize/postgres';
import { expect } from 'chai';
import {
  beforeEach2,
  createSingleTestSequelizeInstance,
  getTestDialect,
  sequelize,
} from '../../support.js';

const dialect = getTestDialect();

if (dialect.startsWith('postgres')) {
  describe('Query', () => {
    describe('aliases that exceed the maximum length of an identifier', () => {
      const taskAlias = 'a'.repeat(64);
      const teamsAlias = 'b'.repeat(64);

      const vars = beforeEach2(async () => {
        const User = sequelize.define('User', {});
        const Task = sequelize.define('Task', {});
        const Team = sequelize.define('Team', {});
        User.belongsTo(Task, { as: taskAlias, foreignKey: 'taskId' });
        User.belongsToMany(Team, { as: teamsAlias, through: 'UserTeam' });

        await sequelize.sync({ force: true });
        const task = await Task.create();
        await User.create({ taskId: task.get('id') });

        return { User };
      });

      it('loses the include without minifyAliases', async () => {
        const user = await vars.User.findOne({
          include: [taskAlias],
          minifyAliases: false,
          rejectOnEmpty: true,
        });

        expect(user.get(taskAlias)).to.equal(undefined);
      });

      it('rejects a belongsToMany include without minifyAliases', async () => {
        await expect(
          vars.User.findOne({ include: [teamsAlias], minifyAliases: false }),
        ).to.be.rejectedWith(DatabaseError, 'specified more than once');
      });

      it('supports grouping by all columns of an include with minifyAliases', async () => {
        const users = await vars.User.findAll({
          attributes: ['id'],
          include: [{ association: taskAlias, attributes: [] }],
          group: ['User.id', `${taskAlias}.*`],
          minifyAliases: true,
        });

        expect(users).to.have.length(1);
      });
    });

    it('does not replace root table names that match minified include aliases', async () => {
      const longAlias = 'associationWithAnAliasLongEnoughToExceedThePostgresIdentifierLimit';

      interface AliasRootModel extends Model<
        InferAttributes<AliasRootModel>,
        InferCreationAttributes<AliasRootModel>
      > {
        id: CreationOptional<number>;
        name: string | null;
        [longAlias]?: NonAttribute<AliasParentModel>;
      }

      const Root = sequelize.define<AliasRootModel>(
        'AliasRoot',
        { name: DataTypes.STRING },
        { tableName: longAlias, timestamps: false },
      );

      interface AliasParentModel extends Model<
        InferAttributes<AliasParentModel>,
        InferCreationAttributes<AliasParentModel>
      > {
        id: CreationOptional<number>;

        rootId: ForeignKey<number | null>;
        firstChild?: NonAttribute<Model>;
        secondChild?: NonAttribute<Model>;
      }

      const Parent = sequelize.define<AliasParentModel>('AliasParent', {}, { timestamps: false });

      const FirstChild = sequelize.define('AliasFirstChild', {}, { timestamps: false });

      const SecondChild = sequelize.define('AliasSecondChild', {}, { timestamps: false });

      Root.hasOne(Parent, { as: longAlias, foreignKey: 'rootId' });
      Parent.hasOne(FirstChild, { as: 'firstChild', foreignKey: 'parentId' });
      Parent.hasOne(SecondChild, { as: 'secondChild', foreignKey: 'parentId' });

      await sequelize.sync({ force: true });
      const root = await Root.create({ name: longAlias });
      const parent = await Parent.create({ rootId: root.id });
      await Promise.all([
        FirstChild.create({ parentId: parent.id }),
        SecondChild.create({ parentId: parent.id }),
      ]);

      const result = await Root.findOne({
        where: { name: longAlias },
        include: [
          {
            association: Root.associations[longAlias],
            include: [
              { association: Parent.associations.firstChild },
              { association: Parent.associations.secondChild },
            ],
          },
        ],
        minifyAliases: true,
        rejectOnEmpty: true,
      });

      expect(result[longAlias]!.firstChild).to.exist;
      expect(result[longAlias]!.secondChild).to.exist;
    });

    describe('Connection Invalidation', () => {
      if (process.env.DIALECT === 'postgres-native') {
        // pg-native does not support statement_timeout
        return;
      }

      async function setUp(clientQueryTimeoutMs: number) {
        const timeoutSequelize = createSingleTestSequelizeInstance<PostgresDialect>({
          statement_timeout: 500, // ms
          query_timeout: clientQueryTimeoutMs,
          pool: {
            max: 1, // having only one helps us know whether the connection was invalidated
            idle: 60_000,
          },
        });

        return { timeoutSequelize, originalPid: await getConnectionPid(timeoutSequelize) };
      }

      async function getConnectionPid(instance: Sequelize<PostgresDialect>) {
        const connection = await instance.pool.acquire();
        const pid = (connection as unknown as { processID: number }).processID;
        instance.pool.release(connection);

        return pid;
      }

      it('reuses connection after statement timeout', async () => {
        // client timeout > statement timeout means that the query should fail with a statement timeout
        const { originalPid, timeoutSequelize } = await setUp(10_000);
        await expect(timeoutSequelize.query('select pg_sleep(1)')).to.eventually.be.rejectedWith(
          DatabaseError,
          'canceling statement due to statement timeout',
        );
        expect(await getConnectionPid(timeoutSequelize)).to.equal(originalPid);
      });

      it('invalidates connection after client-side query timeout', async () => {
        // client timeout < statement timeout means that the query should fail with a read timeout
        const { originalPid, timeoutSequelize } = await setUp(250);
        await expect(timeoutSequelize.query('select pg_sleep(1)')).to.eventually.be.rejectedWith(
          DatabaseError,
          'Query read timeout',
        );
        expect(await getConnectionPid(timeoutSequelize)).to.not.equal(originalPid);
      });
    });
  });
}
