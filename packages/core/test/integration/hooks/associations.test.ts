import type {
  CreationOptional,
  HasManyAddAssociationMixin,
  HasManyRemoveAssociationMixin,
  HasOneSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../support.js';

describe('Hooks associations', () => {
  describe('1:1', () => {
    describe('cascade onUpdate', () => {
      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        id: CreationOptional<number>;
        title: string | null;
        setTask: HasOneSetAssociationMixin<Model, number>;
      }

      let Projects: ModelStatic<ProjectModel>;
      let Tasks: ModelStatic;

      beforeEach(async () => {
        Projects = sequelize.define<ProjectModel, InferAttributes<ProjectModel, { omit: 'id' }>>(
          'Project',
          {
            title: DataTypes.STRING,
          },
        );

        Tasks = sequelize.define('Task', {
          title: DataTypes.STRING,
        });

        Projects.hasOne(Tasks, { foreignKey: { onUpdate: 'CASCADE' }, hooks: true });

        await Projects.sync({ force: true });

        await Tasks.sync({ force: true });
      });

      it('on success', async () => {
        let beforeHook = false;
        let afterHook = false;

        Tasks.beforeUpdate(async () => {
          beforeHook = true;
        });

        Tasks.afterUpdate(async () => {
          afterHook = true;
        });

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });
        await project.setTask(task);
        await project.update({ id: 2 });
        expect(beforeHook).to.be.true;
        expect(afterHook).to.be.true;
      });

      it('on error', async () => {
        Tasks.afterUpdate(async () => {
          throw new Error('Whoops!');
        });

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });

        await expect(project.setTask(task)).to.be.rejectedWith(Error, 'Whoops!');
      });
    });

    describe('no cascade update', () => {
      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        id: CreationOptional<number>;
        title: string | null;
        setTask: HasOneSetAssociationMixin<Model, number>;
      }

      let Projects: ModelStatic<ProjectModel>;
      let Tasks: ModelStatic;

      beforeEach(async () => {
        Projects = sequelize.define<ProjectModel, InferAttributes<ProjectModel, { omit: 'id' }>>(
          'Project',
          {
            title: DataTypes.STRING,
          },
        );

        Tasks = sequelize.define('Task', {
          title: DataTypes.STRING,
        });

        Projects.hasOne(Tasks);
        Tasks.belongsTo(Projects);

        await Projects.sync({ force: true });

        await Tasks.sync({ force: true });
      });

      it('on success', async () => {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();

        Tasks.beforeUpdate(beforeHook);
        Tasks.afterUpdate(afterHook);

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });
        await project.setTask(task);
        await project.update({ id: 2 });
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).to.have.been.calledOnce;
      });

      it('on error', async () => {
        Tasks.afterUpdate(() => {
          throw new Error('Whoops!');
        });

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });

        await expect(project.setTask(task)).to.be.rejectedWith(Error, 'Whoops!');
      });
    });

    describe('no cascade delete #remove', () => {
      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        title: string | null;
        addTask: HasManyAddAssociationMixin<Model, number>;
        removeTask: HasManyRemoveAssociationMixin<Model, number>;
      }

      let Projects: ModelStatic<ProjectModel>;
      let Tasks: ModelStatic;

      beforeEach(async () => {
        Projects = sequelize.define<ProjectModel>('Project', {
          title: DataTypes.STRING,
        });

        Tasks = sequelize.define('Task', {
          title: DataTypes.STRING,
        });

        Projects.hasMany(Tasks);
        Tasks.belongsTo(Projects);

        await Projects.sync({ force: true });

        await Tasks.sync({ force: true });
      });

      it('with no errors', async () => {
        const beforeProject = sinon.spy();
        const afterProject = sinon.spy();
        const beforeTask = sinon.spy();
        const afterTask = sinon.spy();

        Projects.beforeCreate(beforeProject);
        Projects.afterCreate(afterProject);
        Tasks.beforeUpdate(beforeTask);
        Tasks.afterUpdate(afterTask);

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });
        await project.addTask(task);
        await project.removeTask(task);
        expect(beforeProject).to.have.been.called;
        expect(afterProject).to.have.been.called;
        expect(beforeTask).not.to.have.been.called;
        expect(afterTask).not.to.have.been.called;
      });

      it('with errors', async () => {
        const beforeProject = sinon.spy();
        const afterProject = sinon.spy();
        const beforeTask = sinon.spy();
        const afterTask = sinon.spy();

        Projects.beforeCreate(beforeProject);
        Projects.afterCreate(afterProject);
        Tasks.beforeBulkUpdate(() => {
          beforeTask();
          throw new Error('Whoops!');
        });
        Tasks.afterBulkUpdate(afterTask);

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });

        await expect(project.addTask(task)).to.be.rejectedWith(Error, 'Whoops!');
        expect(beforeProject).to.have.been.calledOnce;
        expect(afterProject).to.have.been.calledOnce;
        expect(beforeTask).to.have.been.calledOnce;
        expect(afterTask).not.to.have.been.called;
      });
    });
  });

  describe('1:M no cascade #remove', () => {
    interface ProjectModel extends Model<
      InferAttributes<ProjectModel>,
      InferCreationAttributes<ProjectModel>
    > {
      title: string | null;
      addTask: HasManyAddAssociationMixin<Model, number>;
      removeTask: HasManyRemoveAssociationMixin<Model, number>;
    }

    let Projects: ModelStatic<ProjectModel>;
    let Tasks: ModelStatic;

    beforeEach(async () => {
      Projects = sequelize.define<ProjectModel>('Project', {
        title: DataTypes.STRING,
      });

      Tasks = sequelize.define('Task', {
        title: DataTypes.STRING,
      });

      Projects.hasMany(Tasks);
      Tasks.belongsTo(Projects);

      await sequelize.sync({ force: true });
    });

    it('with no errors', async () => {
      const beforeProject = sinon.spy();
      const afterProject = sinon.spy();
      const beforeTask = sinon.spy();
      const afterTask = sinon.spy();

      Projects.beforeCreate(beforeProject);
      Projects.afterCreate(afterProject);
      Tasks.beforeUpdate(beforeTask);
      Tasks.afterUpdate(afterTask);

      const project = await Projects.create({ title: 'New Project' });
      const task = await Tasks.create({ title: 'New Task' });
      await project.addTask(task);
      await project.removeTask(task);
      expect(beforeProject).to.have.been.called;
      expect(afterProject).to.have.been.called;
      expect(beforeTask).not.to.have.been.called;
      expect(afterTask).not.to.have.been.called;
    });

    it('with errors', async () => {
      let beforeProject = false;
      let afterProject = false;
      let beforeTask = false;
      let afterTask = false;

      Projects.beforeCreate(async () => {
        beforeProject = true;
      });

      Projects.afterCreate(async () => {
        afterProject = true;
      });

      Tasks.beforeBulkUpdate(async () => {
        beforeTask = true;
        throw new Error('Whoops!');
      });

      Tasks.afterBulkUpdate(async () => {
        afterTask = true;
      });

      const project = await Projects.create({ title: 'New Project' });
      const task = await Tasks.create({ title: 'New Task' });

      await expect(project.addTask(task)).to.be.rejectedWith(Error, 'Whoops!');
      expect(beforeProject).to.be.true;
      expect(afterProject).to.be.true;
      expect(beforeTask).to.be.true;
      expect(afterTask).to.be.false;
    });
  });

  describe('M:M', () => {
    describe('cascade #remove', () => {
      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        title: string | null;
        addTask: HasManyAddAssociationMixin<Model, number>;
      }

      let Projects: ModelStatic<ProjectModel>;
      let Tasks: ModelStatic;

      beforeEach(async () => {
        Projects = sequelize.define<ProjectModel>('Project', {
          title: DataTypes.STRING,
        });

        Tasks = sequelize.define('Task', {
          title: DataTypes.STRING,
        });

        Projects.belongsToMany(Tasks, {
          foreignKey: { onDelete: 'CASCADE' },
          otherKey: { onDelete: 'CASCADE' },
          through: 'projects_and_tasks',
          hooks: true,
        });

        await sequelize.sync({ force: true });
      });

      it('with no errors', async () => {
        const beforeProject = sinon.spy();
        const afterProject = sinon.spy();
        const beforeTask = sinon.spy();
        const afterTask = sinon.spy();

        Projects.beforeCreate(beforeProject);
        Projects.afterCreate(afterProject);
        Tasks.beforeDestroy(beforeTask);
        Tasks.afterDestroy(afterTask);

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });
        await project.addTask(task);
        await project.destroy();
        expect(beforeProject).to.have.been.calledOnce;
        expect(afterProject).to.have.been.calledOnce;
        // Since Sequelize does not cascade M:M, these should be false
        expect(beforeTask).not.to.have.been.called;
        expect(afterTask).not.to.have.been.called;
      });

      it('with errors', async () => {
        let beforeProject = false;
        let afterProject = false;
        let beforeTask = false;
        let afterTask = false;

        Projects.beforeCreate(async () => {
          beforeProject = true;
        });

        Projects.afterCreate(async () => {
          afterProject = true;
        });

        Tasks.beforeDestroy(async () => {
          beforeTask = true;
          throw new Error('Whoops!');
        });

        Tasks.afterDestroy(async () => {
          afterTask = true;
        });

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });
        await project.addTask(task);
        await project.destroy();
        expect(beforeProject).to.be.true;
        expect(afterProject).to.be.true;
        expect(beforeTask).to.be.false;
        expect(afterTask).to.be.false;
      });
    });

    describe('no cascade #remove', () => {
      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        title: string | null;
        addTask: HasManyAddAssociationMixin<Model, number>;
        removeTask: HasManyRemoveAssociationMixin<Model, number>;
      }

      let Projects: ModelStatic<ProjectModel>;
      let Tasks: ModelStatic;

      beforeEach(async () => {
        Projects = sequelize.define<ProjectModel>('Project', {
          title: DataTypes.STRING,
        });

        Tasks = sequelize.define('Task', {
          title: DataTypes.STRING,
        });

        Projects.belongsToMany(Tasks, { hooks: true, through: 'project_tasks' });
        Tasks.belongsToMany(Projects, { hooks: true, through: 'project_tasks' });

        await sequelize.sync({ force: true });
      });

      it('with no errors', async () => {
        const beforeProject = sinon.spy();
        const afterProject = sinon.spy();
        const beforeTask = sinon.spy();
        const afterTask = sinon.spy();

        Projects.beforeCreate(beforeProject);
        Projects.afterCreate(afterProject);
        Tasks.beforeUpdate(beforeTask);
        Tasks.afterUpdate(afterTask);

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });
        await project.addTask(task);
        await project.removeTask(task);
        expect(beforeProject).to.have.been.calledOnce;
        expect(afterProject).to.have.been.calledOnce;
        expect(beforeTask).not.to.have.been.called;
        expect(afterTask).not.to.have.been.called;
      });

      it('with errors', async () => {
        let beforeProject = false;
        let afterProject = false;
        let beforeTask = false;
        let afterTask = false;

        Projects.beforeCreate(async () => {
          beforeProject = true;
        });

        Projects.afterCreate(async () => {
          afterProject = true;
        });

        Tasks.beforeUpdate(async () => {
          beforeTask = true;
          throw new Error('Whoops!');
        });

        Tasks.afterUpdate(async () => {
          afterTask = true;
        });

        const project = await Projects.create({ title: 'New Project' });
        const task = await Tasks.create({ title: 'New Task' });
        await project.addTask(task);
        expect(beforeProject).to.be.true;
        expect(afterProject).to.be.true;
        expect(beforeTask).to.be.false;
        expect(afterTask).to.be.false;
      });
    });
  });
});
