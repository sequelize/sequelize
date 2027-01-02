import type {
  BelongsToCreateAssociationMixin,
  CreationOptional,
  IncludeOptions,
  InferAttributes,
  InferCreationAttributes,
  Model,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, sql } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../support.js';

if (sequelize.dialect.supports.groupedLimit) {
  describe('Include separate', () => {
    it('should run a hasMany association in a separate query', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        tasks?: NonAttribute<TaskModel[]>;
      }

      const User = sequelize.define<UserModel>('User', {});

      interface TaskModel extends Model<
        InferAttributes<TaskModel>,
        InferCreationAttributes<TaskModel>
      > {
        createdAt: CreationOptional<Date>;
        updatedAt: CreationOptional<Date>;
      }

      const Task = sequelize.define<
        TaskModel,
        InferAttributes<TaskModel, { omit: 'createdAt' | 'updatedAt' }>
      >('Task', {});
      const sqlSpy = sinon.spy();

      const UserTasks = User.hasMany(Task, { as: 'tasks' });

      await sequelize.sync({ force: true });

      await Promise.all([
        User.create(
          {
            id: 1,
            tasks: [{}, {}, {}],
          },
          {
            include: [UserTasks],
          },
        ),
        User.create(
          {
            id: 2,
            tasks: [{}],
          },
          {
            include: [UserTasks],
          },
        ),
      ]);

      const users = await User.findAll({
        include: [{ association: UserTasks, separate: true }],
        order: [['id', 'ASC']],
        logging: sqlSpy,
      });

      expect(users[0].get('tasks')).to.be.ok;
      expect(users[0].get('tasks')!.length).to.equal(3);
      expect(users[1].get('tasks')).to.be.ok;
      expect(users[1].get('tasks')!.length).to.equal(1);

      expect(users[0].get('tasks')![0].createdAt).to.be.ok;
      expect(users[0].get('tasks')![0].updatedAt).to.be.ok;

      expect(sqlSpy).to.have.been.calledTwice;
    });

    it('should work even if the id was not included', async () => {
      interface UserModel extends Model {
        id: number;
        name: string | null;
        tasks?: Model[];
      }

      const User = sequelize.define<UserModel>('User', {
        name: DataTypes.STRING,
      });

      const Task = sequelize.define('Task', {});
      const sqlSpy = sinon.spy();

      const UserTasks = User.hasMany(Task, { as: 'tasks' });

      await sequelize.sync({ force: true });

      await User.create(
        {
          id: 1,
          tasks: [{}, {}, {}],
        },
        {
          include: [UserTasks],
        },
      );

      const users = await User.findAll({
        attributes: ['name'],
        include: [{ association: UserTasks, separate: true }],
        order: [['id', 'ASC']],
        logging: sqlSpy,
      });

      expect(users[0].get('tasks')).to.be.ok;
      expect(users[0].get('tasks')!.length).to.equal(3);
      expect(sqlSpy).to.have.been.calledTwice;
    });

    it('should work even if include does not specify foreign key attribute with custom sourceKey', async () => {
      interface UserModel extends Model {
        id: number;
        name: string | null;
        userExtraId: number | null;
        tasks?: Model[];
      }

      const User = sequelize.define<UserModel>('User', {
        name: DataTypes.STRING,
        userExtraId: {
          type: DataTypes.INTEGER,
          unique: true,
        },
      });

      const Task = sequelize.define('Task', {
        title: DataTypes.STRING,
      });
      const sqlSpy = sinon.spy();

      const UserTasks = User.hasMany(Task, {
        as: 'tasks',
        foreignKey: 'userId',
        sourceKey: 'userExtraId',
      });

      await sequelize.sync({ force: true });

      await User.create(
        {
          id: 1,
          userExtraId: 222,
          tasks: [{}, {}, {}],
        },
        {
          include: [UserTasks],
        },
      );

      const users = await User.findAll({
        attributes: ['name'],
        include: [
          {
            attributes: ['title'],
            association: UserTasks,
            separate: true,
          },
        ],
        order: [['id', 'ASC']],
        logging: sqlSpy,
      });

      expect(users[0].get('tasks')).to.be.ok;
      expect(users[0].get('tasks')!.length).to.equal(3);
      expect(sqlSpy).to.have.been.calledTwice;
    });

    it('should not break a nested include with null values', async () => {
      const User = sequelize.define('User', {});

      const Team = sequelize.define('Team', {});

      const Company = sequelize.define('Company', {});

      const UserTeam = User.belongsTo(Team);
      const TeamCompany = Team.belongsTo(Company);

      await sequelize.sync({ force: true });
      await User.create({});

      await User.findAll({
        include: [{ association: UserTeam, include: [TeamCompany] }],
      });
    });

    it('should run a hasMany association with limit in a separate query', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        tasks?: NonAttribute<Model[]>;
      }

      const User = sequelize.define<UserModel>('User', {});

      const Task = sequelize.define('Task', {
        userId: {
          type: DataTypes.INTEGER,
          field: 'user_id',
        },
      });
      const sqlSpy = sinon.spy();

      const UserTasks = User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });

      await sequelize.sync({ force: true });

      await Promise.all([
        User.create(
          {
            id: 1,
            tasks: [{}, {}, {}],
          },
          {
            include: [UserTasks],
          },
        ),
        User.create(
          {
            id: 2,
            tasks: [{}, {}, {}, {}],
          },
          {
            include: [UserTasks],
          },
        ),
      ]);

      const users = await User.findAll({
        include: [{ association: UserTasks, limit: 2 }],
        order: [['id', 'ASC']],
        logging: sqlSpy,
      });

      expect(users[0].get('tasks')).to.be.ok;
      expect(users[0].get('tasks')!.length).to.equal(2);
      expect(users[1].get('tasks')).to.be.ok;
      expect(users[1].get('tasks')!.length).to.equal(2);
      expect(sqlSpy).to.have.been.calledTwice;
    });

    it('should run a nested (from a non-separate include) hasMany association in a separate query', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        company?: NonAttribute<CompanyModel>;
      }

      const User = sequelize.define<UserModel>('User', {});

      interface CompanyModel extends Model<
        InferAttributes<CompanyModel>,
        InferCreationAttributes<CompanyModel>
      > {
        tasks?: NonAttribute<Model[]>;
      }

      const Company = sequelize.define<CompanyModel>('Company');

      const Task = sequelize.define('Task', {});
      const sqlSpy = sinon.spy();

      const UserCompany = User.belongsTo(Company, { as: 'company' });
      const CompanyTasks = Company.hasMany(Task, { as: 'tasks' });

      await sequelize.sync({ force: true });

      await Promise.all([
        User.create(
          {
            id: 1,
            company: {
              tasks: [{}, {}, {}],
            },
          },
          {
            include: [{ association: UserCompany, include: [CompanyTasks] }],
          },
        ),
        User.create(
          {
            id: 2,
            company: {
              tasks: [{}],
            },
          },
          {
            include: [{ association: UserCompany, include: [CompanyTasks] }],
          },
        ),
      ]);

      const users = await User.findAll({
        include: [
          {
            association: UserCompany,
            include: [{ association: CompanyTasks, separate: true }],
          },
        ],
        order: [['id', 'ASC']],
        logging: sqlSpy,
      });

      expect(users[0].get('company')!.get('tasks')).to.be.ok;
      expect(users[0].get('company')!.get('tasks')!.length).to.equal(3);
      expect(users[1].get('company')!.get('tasks')).to.be.ok;
      expect(users[1].get('company')!.get('tasks')!.length).to.equal(1);
      expect(sqlSpy).to.have.been.calledTwice;
    });

    it('should work having a separate include between a parent and child include', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        tasks?: NonAttribute<TaskModel[]>;
      }

      const User = sequelize.define<UserModel>('User', {});

      const Project = sequelize.define('Project');

      interface CompanyModel extends Model<
        InferAttributes<CompanyModel>,
        InferCreationAttributes<CompanyModel>
      > {
        users?: NonAttribute<UserModel[]>;
      }

      const Company = sequelize.define<CompanyModel>('Company');

      interface TaskModel extends Model<
        InferAttributes<TaskModel>,
        InferCreationAttributes<TaskModel>
      > {
        project?: NonAttribute<Model>;
      }

      const Task = sequelize.define<TaskModel>('Task', {});
      const sqlSpy = sinon.spy();

      const CompanyUsers = Company.hasMany(User, { as: 'users' });
      const UserTasks = User.hasMany(Task, { as: 'tasks' });
      const TaskProject = Task.belongsTo(Project, { as: 'project' });

      await sequelize.sync({ force: true });

      await Promise.all([
        Company.create(
          {
            id: 1,
            users: [
              {
                tasks: [{ project: {} }, { project: {} }, { project: {} }],
              },
            ],
          },
          {
            include: [
              {
                association: CompanyUsers,
                include: [
                  {
                    association: UserTasks,
                    include: [TaskProject],
                  },
                ],
              },
            ],
          },
        ),
      ]);

      const companies = await Company.findAll({
        include: [
          {
            association: CompanyUsers,
            include: [
              {
                association: UserTasks,
                separate: true,
                include: [TaskProject],
              },
            ],
          },
        ],
        order: [['id', 'ASC']],
        logging: sqlSpy,
      });

      expect(sqlSpy).to.have.been.calledTwice;

      expect(companies[0].users![0].tasks![0].project).to.be.ok;
    });

    it('should run two nested hasMany association in a separate queries', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        projects?: NonAttribute<ProjectModel[]>;
      }

      const User = sequelize.define<UserModel>('User', {});

      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        id: CreationOptional<number>;
        tasks?: NonAttribute<Model[]>;
      }

      const Project = sequelize.define<ProjectModel, InferAttributes<ProjectModel, { omit: 'id' }>>(
        'Project',
        {},
      );

      const Task = sequelize.define('Task', {});
      const sqlSpy = sinon.spy();

      const UserProjects = User.hasMany(Project, { as: 'projects' });
      const ProjectTasks = Project.hasMany(Task, { as: 'tasks' });

      await sequelize.sync({ force: true });

      await Promise.all([
        User.create(
          {
            id: 1,
            projects: [
              {
                id: 1,
                tasks: [{}, {}, {}],
              },
              {
                id: 2,
                tasks: [{}],
              },
            ],
          },
          {
            include: [{ association: UserProjects, include: [ProjectTasks] }],
          },
        ),
        User.create(
          {
            id: 2,
            projects: [
              {
                id: 3,
                tasks: [{}, {}],
              },
            ],
          },
          {
            include: [{ association: UserProjects, include: [ProjectTasks] }],
          },
        ),
      ]);

      const users = await User.findAll({
        include: [
          {
            association: UserProjects,
            separate: true,
            include: [{ association: ProjectTasks, separate: true }],
          },
        ],
        order: [['id', 'ASC']],
        logging: sqlSpy,
      });

      const u1projects = users[0].get('projects');

      expect(u1projects).to.be.ok;
      expect(u1projects![0].get('tasks')).to.be.ok;
      expect(u1projects![1].get('tasks')).to.be.ok;
      expect(u1projects!.length).to.equal(2);

      // WTB ES2015 syntax ...
      expect(u1projects!.find(p => p.id === 1)!.get('tasks')!.length).to.equal(3);
      expect(u1projects!.find(p => p.id === 2)!.get('tasks')!.length).to.equal(1);

      expect(users[1].get('projects')).to.be.ok;
      expect(users[1].get('projects')![0].get('tasks')).to.be.ok;
      expect(users[1].get('projects')!.length).to.equal(1);
      expect(users[1].get('projects')![0].get('tasks')!.length).to.equal(2);

      expect(sqlSpy).to.have.been.calledThrice;
    });

    it('should work with two schema models in a hasMany association', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        tasks?: NonAttribute<TaskModel[]>;
      }

      const User = sequelize.define<UserModel>('User', {}, { schema: 'archive' });

      interface TaskModel extends Model<
        InferAttributes<TaskModel>,
        InferCreationAttributes<TaskModel>
      > {
        id: number;
        title: string | null;
      }

      const Task = sequelize.define<TaskModel>(
        'Task',
        {
          id: { type: DataTypes.INTEGER, primaryKey: true },
          title: DataTypes.STRING,
        },
        { schema: 'archive' },
      );

      const UserTasks = User.hasMany(Task, { as: 'tasks' });

      await sequelize.createSchema('archive');
      await sequelize.sync({ force: true });

      await Promise.all([
        User.create(
          {
            id: 1,
            tasks: [
              { id: 1, title: 'b' },
              { id: 2, title: 'd' },
              { id: 3, title: 'c' },
              { id: 4, title: 'a' },
            ],
          },
          {
            include: [UserTasks],
          },
        ),
        User.create(
          {
            id: 2,
            tasks: [
              { id: 5, title: 'a' },
              { id: 6, title: 'c' },
              { id: 7, title: 'b' },
            ],
          },
          {
            include: [UserTasks],
          },
        ),
      ]);

      const result = await User.findAll({
        include: [{ model: Task, limit: 2, as: 'tasks', order: [['id', 'ASC']] }],
        order: [['id', 'ASC']],
      });

      expect(result[0].tasks!.length).to.equal(2);
      expect(result[0].tasks![0].title).to.equal('b');
      expect(result[0].tasks![1].title).to.equal('d');

      expect(result[1].tasks!.length).to.equal(2);
      expect(result[1].tasks![0].title).to.equal('a');
      expect(result[1].tasks![1].title).to.equal('c');
      await sequelize.queryInterface.dropAllTables({ schema: 'archive' });
      await sequelize.dropSchema('archive');
      const schemas = await sequelize.queryInterface.listSchemas();
      expect(schemas).to.not.include('archive');
    });

    it('should work with required non-separate parent and required child', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        id: CreationOptional<number>;

        createCompany: BelongsToCreateAssociationMixin<CompanyModel>;
        tasks?: NonAttribute<TaskModel[]>;
        company?: NonAttribute<CompanyModel>;
      }

      const User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' }>>(
        'User',
        {},
      );

      interface TaskModel extends Model<
        InferAttributes<TaskModel>,
        InferCreationAttributes<TaskModel>
      > {
        id: CreationOptional<number>;

        createUser: BelongsToCreateAssociationMixin<UserModel>;
        user?: NonAttribute<UserModel>;
      }

      const Task = sequelize.define<TaskModel, InferAttributes<TaskModel, { omit: 'id' }>>(
        'Task',
        {},
      );

      interface CompanyModel extends Model<
        InferAttributes<CompanyModel>,
        InferCreationAttributes<CompanyModel>
      > {
        id: CreationOptional<number>;
      }

      const Company = sequelize.define<CompanyModel, InferAttributes<CompanyModel, { omit: 'id' }>>(
        'Company',
        {},
      );

      const TaskUser = Task.belongsTo(User);
      const UserTasks = User.hasMany(Task);
      const UserCompany = User.belongsTo(Company);

      await sequelize.sync({ force: true });

      const task = await Task.create({ id: 1 });
      const user = await task.createUser({ id: 2 });
      await user.createCompany({ id: 3 });

      const results = await Task.findAll({
        include: [
          {
            association: TaskUser,
            required: true,
            include: [
              {
                association: UserTasks,
                attributes: ['userId'],
                separate: true,
                include: [
                  {
                    association: TaskUser,
                    attributes: ['id'],
                    required: true,
                    include: [
                      {
                        association: UserCompany,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      });

      expect(results.length).to.equal(1);
      expect(results[0].id).to.equal(1);
      expect(results[0].user!.id).to.equal(2);
      expect(results[0].user!.tasks!.length).to.equal(1);
      expect(results[0].user!.tasks![0].user!.id).to.equal(2);
      expect(results[0].user!.tasks![0].user!.company!.id).to.equal(3);
    });

    it('should run a separate include with where and limit next to a duplicating include under findByPk', async () => {
      interface CompanyModel extends Model<
        InferAttributes<CompanyModel>,
        InferCreationAttributes<CompanyModel>
      > {
        users?: NonAttribute<UserModel[]>;
      }

      const Company = sequelize.define<CompanyModel>('Company', {});

      interface UserModel extends Model {
        id: number;
        tasks?: TaskModel[];
      }

      const User = sequelize.define<UserModel>('User', {});

      const Project = sequelize.define('Project', {});

      interface TaskModel extends Model {
        done: boolean | null;
      }

      const Task = sequelize.define<TaskModel>('Task', { done: DataTypes.BOOLEAN });

      Company.hasMany(User, { as: 'users' });
      User.hasMany(Project, { as: 'projects' });
      User.hasMany(Task, { as: 'tasks' });

      await sequelize.sync({ force: true });
      await Company.create({ id: 1 });
      await User.bulkCreate([
        { id: 1, companyId: 1 },
        { id: 2, companyId: 1 },
      ]);
      await Project.bulkCreate([{ userId: 1 }, { userId: 2 }]);
      await Task.bulkCreate([
        { userId: 1, done: true },
        { userId: 1, done: true },
        { userId: 1, done: true },
        { userId: 2, done: true },
        { userId: 2, done: false },
      ]);

      const company = await Company.findByPk(1, {
        include: [
          {
            association: 'users',
            include: [
              'projects',
              { association: 'tasks', separate: true, where: { done: true }, limit: 2 },
            ],
          },
        ],
        rejectOnEmpty: true,
      });

      const tasksByUser = Object.fromEntries(
        company.users!.map(user => [user.id, user.tasks!.map(task => task.done)]),
      );
      expect(tasksByUser).to.deep.equal({ 1: [true, true], 2: [true] });
    });

    it('should order a limited separate include by an attribute that is not selected', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        tasks?: NonAttribute<TaskModel[]>;
      }

      const User = sequelize.define<UserModel>('User', {});

      interface TaskModel extends Model<
        InferAttributes<TaskModel>,
        InferCreationAttributes<TaskModel>
      > {
        id: CreationOptional<number>;
        position: number | null;
        userId: CreationOptional<number | null>;
      }

      const Task = sequelize.define<
        TaskModel,
        InferAttributes<TaskModel, { omit: 'id' | 'userId' }>
      >('Task', { position: DataTypes.INTEGER });

      User.hasMany(Task, { as: 'tasks' });

      await sequelize.sync({ force: true });
      await User.create({ id: 1 });
      await Task.bulkCreate([
        { id: 1, userId: 1, position: 3 },
        { id: 2, userId: 1, position: 2 },
        { id: 3, userId: 1, position: 1 },
      ]);

      const user = await User.findByPk(1, {
        include: [
          {
            association: 'tasks',
            separate: true,
            attributes: ['id', 'userId'],
            order: [['position', 'ASC']],
            limit: 2,
          },
        ],
        rejectOnEmpty: true,
      });

      expect(user.tasks!.map(task => task.id)).to.deep.equal([3, 2]);
    });

    it('should apply the limit of a separate include to its rows, not to the rows of its own includes', async () => {
      interface CompanyModel extends Model<
        InferAttributes<CompanyModel>,
        InferCreationAttributes<CompanyModel>
      > {
        users?: NonAttribute<UserModel[]>;
      }

      const Company = sequelize.define<CompanyModel>('Company', {});

      interface UserModel extends Model {
        id: number;
        tasks?: Model[];
      }

      const User = sequelize.define<UserModel>('User', {});

      const Task = sequelize.define('Task', {});

      Company.hasMany(User, { as: 'users' });
      User.hasMany(Task, { as: 'tasks' });

      await sequelize.sync({ force: true });
      await Company.create({ id: 1 });
      await User.bulkCreate([
        { id: 1, companyId: 1 },
        { id: 2, companyId: 1 },
      ]);
      await Task.bulkCreate([{ userId: 1 }, { userId: 1 }, { userId: 1 }, { userId: 2 }]);

      const company = await Company.findByPk(1, {
        include: [
          {
            association: 'users',
            separate: true,
            limit: 2,
            order: [['id', 'ASC']],
            include: ['tasks'],
          },
        ],
        rejectOnEmpty: true,
      });

      expect(company.users!.map(user => [user.id, user.tasks!.length])).to.deep.equal([
        [1, 3],
        [2, 1],
      ]);
    });

    it('should apply the limit of a separate include after filtering on its required nested includes', async () => {
      interface CompanyModel extends Model<
        InferAttributes<CompanyModel>,
        InferCreationAttributes<CompanyModel>
      > {
        users?: NonAttribute<UserModel[]>;
      }

      const Company = sequelize.define<CompanyModel>('Company', {});

      interface UserModel extends Model {
        id: number;
        tasks?: Model[];
      }

      const User = sequelize.define<UserModel>('User', {});

      const Task = sequelize.define('Task', {});

      const Step = sequelize.define('Step', {});

      Company.hasMany(User, { as: 'users' });
      User.hasMany(Task, { as: 'tasks' });
      Task.hasMany(Step, { as: 'steps' });

      await sequelize.sync({ force: true });
      await Company.create({ id: 1 });
      await User.bulkCreate([
        { id: 1, companyId: 1 },
        { id: 2, companyId: 1 },
        { id: 3, companyId: 1 },
      ]);
      await Task.bulkCreate([
        { id: 1, userId: 2 },
        { id: 2, userId: 2 },
        { id: 3, userId: 3 },
        { id: 4, userId: 3 },
      ]);
      await Step.bulkCreate([{ taskId: 3 }, { taskId: 3 }, { taskId: 4 }]);

      const findUsers = async (nestedInclude: IncludeOptions) => {
        const company = await Company.findByPk(1, {
          include: [
            {
              association: 'users',
              separate: true,
              limit: 2,
              order: [['id', 'ASC']],
              include: [nestedInclude],
            },
          ],
          rejectOnEmpty: true,
        });

        return company.users!.map(user => [user.id, user.tasks!.length]);
      };

      expect(await findUsers({ association: 'tasks', required: true })).to.deep.equal([
        [2, 2],
        [3, 2],
      ]);
      expect(
        await findUsers({
          association: 'tasks',
          required: true,
          include: [{ association: 'steps', required: true }],
        }),
      ).to.deep.equal([[3, 2]]);
    });

    it('should load the rows of a limited separate include once when several results share the same parent', async () => {
      interface CompanyModel extends Model<
        InferAttributes<CompanyModel>,
        InferCreationAttributes<CompanyModel>
      > {
        tasks?: NonAttribute<TaskModel[]>;
      }

      const Company = sequelize.define<CompanyModel>('Company', {});

      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        company?: NonAttribute<CompanyModel>;
      }

      const User = sequelize.define<UserModel>('User', {});

      interface TaskModel extends Model<
        InferAttributes<TaskModel>,
        InferCreationAttributes<TaskModel>
      > {
        id: CreationOptional<number>;

        companyId: CreationOptional<number | null>;
      }

      const Task = sequelize.define<
        TaskModel,
        InferAttributes<TaskModel, { omit: 'id' | 'companyId' }>
      >('Task', {});

      User.belongsTo(Company, { as: 'company' });
      Company.hasMany(Task, { as: 'tasks' });
      Task.belongsTo(User, { as: 'user' });

      await sequelize.sync({ force: true });
      await Company.bulkCreate([{ id: 1 }, { id: 2 }]);
      await User.bulkCreate([
        { id: 1, companyId: 1 },
        { id: 2, companyId: 1 },
        { id: 3, companyId: 2 },
      ]);
      await Task.bulkCreate([
        { id: 1, companyId: 1 },
        { id: 2, companyId: 1 },
        { id: 3, companyId: 1 },
        { id: 4, companyId: 2 },
      ]);

      const findTasks = async (include: string[]) => {
        const users = await User.findAll({
          include: [
            {
              association: 'company',
              include: [
                {
                  association: 'tasks',
                  separate: true,
                  limit: 2,
                  order: [['id', 'ASC']],
                  include,
                },
              ],
            },
          ],
          order: [['id', 'ASC']],
        });

        return users.map(user => user.company!.tasks!.map(task => task.id));
      };

      expect(await findTasks([])).to.deep.equal([[1, 2], [1, 2], [4]]);
      expect(await findTasks(['user'])).to.deep.equal([[1, 2], [1, 2], [4]]);
    });

    it('does not modify values that look like the placeholder used for grouped limits', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        tasks?: NonAttribute<Model[]>;
      }

      const User = sequelize.define<UserModel>('User', {});

      const Task = sequelize.define('Task', {});
      const UserTasks = User.hasMany(Task, { as: 'tasks' });

      await sequelize.sync({ force: true });
      await User.bulkCreate([{ id: 1 }, { id: 2 }]);
      await Task.bulkCreate([{ userId: 1 }, { userId: 1 }, { userId: 1 }, { userId: 2 }]);

      const placeholderLookalike = '"$PLACEHOLDER$" = true';
      const users = await User.findAll({
        include: [
          {
            association: UserTasks,
            separate: true,
            limit: 2,
            attributes: ['id', 'userId', [sql`${placeholderLookalike}`, 'marker']],
          },
        ],
        order: [['id', 'ASC']],
      });

      expect(users.map(user => user.tasks!.length)).to.deep.equal([2, 1]);
      for (const user of users) {
        for (const task of user.tasks!) {
          expect(task.get('marker')).to.equal(placeholderLookalike);
        }
      }
    });
  });
}
