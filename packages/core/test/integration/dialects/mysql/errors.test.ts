import type {
  BelongsToManySetAssociationsMixin,
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes, ForeignKeyConstraintError } from '@sequelize/core';
import { expect } from 'chai';
import { getTestDialect, sequelize } from '../../support.js';

const dialect = getTestDialect();

if (dialect === 'mysql' || dialect === 'mariadb') {
  describe('[MySQL and MariaDB Specific] Errors ForeignKeyConstraintError', () => {
    async function expectForeignKeyError(
      promise: Promise<unknown>,
      expected: Record<string, unknown>,
    ) {
      const error = await expect(promise).to.be.rejectedWith(ForeignKeyConstraintError);

      expect(error).to.deep.include(expected);
    }

    let Task: ModelStatic;

    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      id: CreationOptional<number>;
      username: string | null;
      setTasks: BelongsToManySetAssociationsMixin<Model, number>;
    }

    let User: ModelStatic<UserModel>;

    beforeEach(() => {
      Task = sequelize.define('task', { title: DataTypes.STRING });
      User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' }>>('user', {
        username: DataTypes.STRING,
      });
      sequelize.define('tasksusers', {
        userId: DataTypes.INTEGER,
        taskId: DataTypes.INTEGER,
      });

      User.belongsToMany(Task, {
        foreignKey: { onDelete: 'RESTRICT' },
        through: 'tasksusers',
        otherKey: { onDelete: 'RESTRICT' },
      });

      Task.belongsTo(User, { foreignKey: 'primaryUserId', as: 'primaryUsers' });
    });

    it('in context of DELETE restriction', async () => {
      await sequelize.sync({ force: true });

      const [user1, task1] = await Promise.all([
        User.create({ id: 67, username: 'foo' }),
        Task.create({ id: 52, title: 'task' }),
      ]);

      await user1.setTasks([task1]);

      await Promise.all([
        expectForeignKeyError(user1.destroy(), {
          fields: ['userId'],
          table: 'users',
          value: undefined,
          index: 'tasksusers_ibfk_1',
          reltype: 'parent',
        }),
        expectForeignKeyError(task1.destroy(), {
          fields: ['taskId'],
          table: 'tasks',
          value: undefined,
          index: 'tasksusers_ibfk_2',
          reltype: 'parent',
        }),
      ]);
    });

    it('in context of missing relation', async () => {
      await sequelize.sync({ force: true });

      await expectForeignKeyError(Task.create({ title: 'task', primaryUserId: 5 }), {
        fields: ['primaryUserId'],
        table: 'users',
        value: 5,
        index: 'tasks_ibfk_1',
        reltype: 'child',
      });
    });
  });
}
