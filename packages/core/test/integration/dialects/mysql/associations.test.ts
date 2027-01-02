import type {
  BelongsToManyAddAssociationMixin,
  BelongsToManyGetAssociationsMixin,
  BelongsToManyRemoveAssociationMixin,
  BelongsToManyRemoveAssociationsMixin,
  BelongsToManySetAssociationsMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { getTestDialect, rand, sequelize } from '../../support.js';

const dialect = getTestDialect();

if (dialect === 'mysql' || dialect === 'mariadb') {
  describe('[MySQL and MariaDB Specific] Associations', () => {
    describe('many-to-many', () => {
      describe('where tables have the same prefix', () => {
        it('should create a table wp_table1wp_table2s', async () => {
          const Table2 = sequelize.define('wp_table2', { foo: DataTypes.STRING });

          const Table1 = sequelize.define('wp_table1', { foo: DataTypes.STRING });

          Table1.belongsToMany(Table2, { through: 'wp_table1swp_table2s' });
          Table2.belongsToMany(Table1, { through: 'wp_table1swp_table2s' });
          await Table1.sync({ force: true });
          await Table2.sync({ force: true });
          expect(sequelize.models.get('wp_table1swp_table2s')).to.exist;
        });
      });

      describe('when join table name is specified', () => {
        beforeEach(async () => {
          const Table2 = sequelize.define('ms_table1', { foo: DataTypes.STRING });

          const Table1 = sequelize.define('ms_table2', { foo: DataTypes.STRING });

          Table1.belongsToMany(Table2, { through: 'table1_to_table2' });
          Table2.belongsToMany(Table1, { through: 'table1_to_table2' });
          await Table1.sync({ force: true });
          await Table2.sync({ force: true });
        });

        it('should not use only a specified name', () => {
          expect(sequelize.models.get('ms_table1sms_table2s')).not.to.exist;
          expect(sequelize.models.get('table1_to_table2')).to.exist;
        });
      });
    });

    describe('HasMany', () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        name: string | null;
        getTasks: BelongsToManyGetAssociationsMixin<Model>;
        setTasks: BelongsToManySetAssociationsMixin<Model, number>;
        addTask: BelongsToManyAddAssociationMixin<Model, number>;
        removeTask: BelongsToManyRemoveAssociationMixin<Model, number>;
        removeTasks: BelongsToManyRemoveAssociationsMixin<Model, number>;
      }

      let user: UserModel;
      let tasks: Model[];

      beforeEach(async () => {
        const User = sequelize.define<UserModel>(`User${rand()}`, { name: DataTypes.STRING });
        const Task = sequelize.define(`Task${rand()}`, { name: DataTypes.STRING });

        User.belongsToMany(Task, { as: 'Tasks', through: 'UserTasks', inverse: { as: 'Users' } });

        await sequelize.sync({ force: true });
        user = await User.create({ name: 'User' });
        tasks = await Promise.all(
          ['Task1', 'Task2', 'Task3', 'Task4', 'Task5'].map(async name => Task.create({ name })),
        );
      });

      it('should correctly add an association to the dao', async () => {
        expect(await user.getTasks()).to.have.length(0);
        await user.addTask(tasks[0]);
        expect(await user.getTasks()).to.have.length(1);
      });

      it('should correctly remove associated objects', async () => {
        expect(await user.getTasks()).to.have.length(0);
        await user.setTasks(tasks);
        expect(await user.getTasks()).to.have.length(5);
        await user.removeTask(tasks[0]);
        expect(await user.getTasks()).to.have.length(4);
        await user.removeTasks([tasks[1], tasks[2]]);
        expect(await user.getTasks()).to.have.length(2);
      });
    });
  });
}
