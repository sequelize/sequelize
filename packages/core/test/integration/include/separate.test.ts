import { DataTypes, sql } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import * as Support from '../support.js';

const current = Support.sequelize;

if (current.dialect.supports.groupedLimit) {
  describe(Support.getTestDialectTeaser('Include'), () => {
    describe('separate', () => {
      it('should run a hasMany association in a separate query', async function () {
        const User = this.sequelize.define('User', {});
        const Task = this.sequelize.define('Task', {});
        const sqlSpy = sinon.spy();

        User.Tasks = User.hasMany(Task, { as: 'tasks' });

        await this.sequelize.sync({ force: true });

        await Promise.all([
          User.create(
            {
              id: 1,
              tasks: [{}, {}, {}],
            },
            {
              include: [User.Tasks],
            },
          ),
          User.create(
            {
              id: 2,
              tasks: [{}],
            },
            {
              include: [User.Tasks],
            },
          ),
        ]);

        const users = await User.findAll({
          include: [{ association: User.Tasks, separate: true }],
          order: [['id', 'ASC']],
          logging: sqlSpy,
        });

        expect(users[0].get('tasks')).to.be.ok;
        expect(users[0].get('tasks').length).to.equal(3);
        expect(users[1].get('tasks')).to.be.ok;
        expect(users[1].get('tasks').length).to.equal(1);

        expect(users[0].get('tasks')[0].createdAt).to.be.ok;
        expect(users[0].get('tasks')[0].updatedAt).to.be.ok;

        expect(sqlSpy).to.have.been.calledTwice;
      });

      it('should work even if the id was not included', async function () {
        const User = this.sequelize.define('User', {
          name: DataTypes.STRING,
        });
        const Task = this.sequelize.define('Task', {});
        const sqlSpy = sinon.spy();

        User.Tasks = User.hasMany(Task, { as: 'tasks' });

        await this.sequelize.sync({ force: true });

        await User.create(
          {
            id: 1,
            tasks: [{}, {}, {}],
          },
          {
            include: [User.Tasks],
          },
        );

        const users = await User.findAll({
          attributes: ['name'],
          include: [{ association: User.Tasks, separate: true }],
          order: [['id', 'ASC']],
          logging: sqlSpy,
        });

        expect(users[0].get('tasks')).to.be.ok;
        expect(users[0].get('tasks').length).to.equal(3);
        expect(sqlSpy).to.have.been.calledTwice;
      });

      it('should work even if include does not specify foreign key attribute with custom sourceKey', async function () {
        const User = this.sequelize.define('User', {
          name: DataTypes.STRING,
          userExtraId: {
            type: DataTypes.INTEGER,
            unique: true,
          },
        });
        const Task = this.sequelize.define('Task', {
          title: DataTypes.STRING,
        });
        const sqlSpy = sinon.spy();

        User.Tasks = User.hasMany(Task, {
          as: 'tasks',
          foreignKey: 'userId',
          sourceKey: 'userExtraId',
        });

        await this.sequelize.sync({ force: true });

        await User.create(
          {
            id: 1,
            userExtraId: 222,
            tasks: [{}, {}, {}],
          },
          {
            include: [User.Tasks],
          },
        );

        const users = await User.findAll({
          attributes: ['name'],
          include: [
            {
              attributes: ['title'],
              association: User.Tasks,
              separate: true,
            },
          ],
          order: [['id', 'ASC']],
          logging: sqlSpy,
        });

        expect(users[0].get('tasks')).to.be.ok;
        expect(users[0].get('tasks').length).to.equal(3);
        expect(sqlSpy).to.have.been.calledTwice;
      });

      it('should not break a nested include with null values', async function () {
        const User = this.sequelize.define('User', {});
        const Team = this.sequelize.define('Team', {});
        const Company = this.sequelize.define('Company', {});

        User.Team = User.belongsTo(Team);
        Team.Company = Team.belongsTo(Company);

        await this.sequelize.sync({ force: true });
        await User.create({});

        await User.findAll({
          include: [{ association: User.Team, include: [Team.Company] }],
        });
      });

      it('should run a hasMany association with limit in a separate query', async function () {
        const User = this.sequelize.define('User', {});
        const Task = this.sequelize.define('Task', {
          userId: {
            type: DataTypes.INTEGER,
            field: 'user_id',
          },
        });
        const sqlSpy = sinon.spy();

        User.Tasks = User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });

        await this.sequelize.sync({ force: true });

        await Promise.all([
          User.create(
            {
              id: 1,
              tasks: [{}, {}, {}],
            },
            {
              include: [User.Tasks],
            },
          ),
          User.create(
            {
              id: 2,
              tasks: [{}, {}, {}, {}],
            },
            {
              include: [User.Tasks],
            },
          ),
        ]);

        const users = await User.findAll({
          include: [{ association: User.Tasks, limit: 2 }],
          order: [['id', 'ASC']],
          logging: sqlSpy,
        });

        expect(users[0].get('tasks')).to.be.ok;
        expect(users[0].get('tasks').length).to.equal(2);
        expect(users[1].get('tasks')).to.be.ok;
        expect(users[1].get('tasks').length).to.equal(2);
        expect(sqlSpy).to.have.been.calledTwice;
      });

      it('should run a nested (from a non-separate include) hasMany association in a separate query', async function () {
        const User = this.sequelize.define('User', {});
        const Company = this.sequelize.define('Company');
        const Task = this.sequelize.define('Task', {});
        const sqlSpy = sinon.spy();

        User.Company = User.belongsTo(Company, { as: 'company' });
        Company.Tasks = Company.hasMany(Task, { as: 'tasks' });

        await this.sequelize.sync({ force: true });

        await Promise.all([
          User.create(
            {
              id: 1,
              company: {
                tasks: [{}, {}, {}],
              },
            },
            {
              include: [{ association: User.Company, include: [Company.Tasks] }],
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
              include: [{ association: User.Company, include: [Company.Tasks] }],
            },
          ),
        ]);

        const users = await User.findAll({
          include: [
            {
              association: User.Company,
              include: [{ association: Company.Tasks, separate: true }],
            },
          ],
          order: [['id', 'ASC']],
          logging: sqlSpy,
        });

        expect(users[0].get('company').get('tasks')).to.be.ok;
        expect(users[0].get('company').get('tasks').length).to.equal(3);
        expect(users[1].get('company').get('tasks')).to.be.ok;
        expect(users[1].get('company').get('tasks').length).to.equal(1);
        expect(sqlSpy).to.have.been.calledTwice;
      });

      it('should work having a separate include between a parent and child include', async function () {
        const User = this.sequelize.define('User', {});
        const Project = this.sequelize.define('Project');
        const Company = this.sequelize.define('Company');
        const Task = this.sequelize.define('Task', {});
        const sqlSpy = sinon.spy();

        Company.Users = Company.hasMany(User, { as: 'users' });
        User.Tasks = User.hasMany(Task, { as: 'tasks' });
        Task.Project = Task.belongsTo(Project, { as: 'project' });

        await this.sequelize.sync({ force: true });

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
                  association: Company.Users,
                  include: [
                    {
                      association: User.Tasks,
                      include: [Task.Project],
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
              association: Company.Users,
              include: [
                {
                  association: User.Tasks,
                  separate: true,
                  include: [Task.Project],
                },
              ],
            },
          ],
          order: [['id', 'ASC']],
          logging: sqlSpy,
        });

        expect(sqlSpy).to.have.been.calledTwice;

        expect(companies[0].users[0].tasks[0].project).to.be.ok;
      });

      it('should run two nested hasMany association in a separate queries', async function () {
        const User = this.sequelize.define('User', {});
        const Project = this.sequelize.define('Project', {});
        const Task = this.sequelize.define('Task', {});
        const sqlSpy = sinon.spy();

        User.Projects = User.hasMany(Project, { as: 'projects' });
        Project.Tasks = Project.hasMany(Task, { as: 'tasks' });

        await this.sequelize.sync({ force: true });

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
              include: [{ association: User.Projects, include: [Project.Tasks] }],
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
              include: [{ association: User.Projects, include: [Project.Tasks] }],
            },
          ),
        ]);

        const users = await User.findAll({
          include: [
            {
              association: User.Projects,
              separate: true,
              include: [{ association: Project.Tasks, separate: true }],
            },
          ],
          order: [['id', 'ASC']],
          logging: sqlSpy,
        });

        const u1projects = users[0].get('projects');

        expect(u1projects).to.be.ok;
        expect(u1projects[0].get('tasks')).to.be.ok;
        expect(u1projects[1].get('tasks')).to.be.ok;
        expect(u1projects.length).to.equal(2);

        // WTB ES2015 syntax ...
        expect(u1projects.find((p: any) => p.id === 1).get('tasks').length).to.equal(3);
        expect(u1projects.find((p: any) => p.id === 2).get('tasks').length).to.equal(1);

        expect(users[1].get('projects')).to.be.ok;
        expect(users[1].get('projects')[0].get('tasks')).to.be.ok;
        expect(users[1].get('projects').length).to.equal(1);
        expect(users[1].get('projects')[0].get('tasks').length).to.equal(2);

        expect(sqlSpy).to.have.been.calledThrice;
      });

      it('should work with two schema models in a hasMany association', async function () {
        const User = this.sequelize.define('User', {}, { schema: 'archive' });
        const Task = this.sequelize.define(
          'Task',
          {
            id: { type: DataTypes.INTEGER, primaryKey: true },
            title: DataTypes.STRING,
          },
          { schema: 'archive' },
        );

        User.Tasks = User.hasMany(Task, { as: 'tasks' });

        await this.sequelize.createSchema('archive');
        await this.sequelize.sync({ force: true });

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
              include: [User.Tasks],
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
              include: [User.Tasks],
            },
          ),
        ]);

        const result = await User.findAll({
          include: [{ model: Task, limit: 2, as: 'tasks', order: [['id', 'ASC']] }],
          order: [['id', 'ASC']],
        });

        expect(result[0].tasks.length).to.equal(2);
        expect(result[0].tasks[0].title).to.equal('b');
        expect(result[0].tasks[1].title).to.equal('d');

        expect(result[1].tasks.length).to.equal(2);
        expect(result[1].tasks[0].title).to.equal('a');
        expect(result[1].tasks[1].title).to.equal('c');
        await this.sequelize.queryInterface.dropAllTables({ schema: 'archive' });
        await this.sequelize.dropSchema('archive');
        const schemas = await this.sequelize.queryInterface.listSchemas();
        expect(schemas).to.not.include('archive');
      });

      it('should work with required non-separate parent and required child', async function () {
        const User = this.sequelize.define('User', {});
        const Task = this.sequelize.define('Task', {});
        const Company = this.sequelize.define('Company', {});

        Task.User = Task.belongsTo(User);
        User.Tasks = User.hasMany(Task);
        User.Company = User.belongsTo(Company);

        await this.sequelize.sync({ force: true });

        const task = await Task.create({ id: 1 });
        const user = await task.createUser({ id: 2 });
        await user.createCompany({ id: 3 });

        const results = await Task.findAll({
          include: [
            {
              association: Task.User,
              required: true,
              include: [
                {
                  association: User.Tasks,
                  attributes: ['userId'],
                  separate: true,
                  include: [
                    {
                      association: Task.User,
                      attributes: ['id'],
                      required: true,
                      include: [
                        {
                          association: User.Company,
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
        expect(results[0].user.id).to.equal(2);
        expect(results[0].user.tasks.length).to.equal(1);
        expect(results[0].user.tasks[0].user.id).to.equal(2);
        expect(results[0].user.tasks[0].user.company.id).to.equal(3);
      });

      it('should run a separate include with where and limit next to a duplicating include under findByPk', async function () {
        const Company = this.sequelize.define('Company', {});
        const User = this.sequelize.define('User', {});
        const Project = this.sequelize.define('Project', {});
        const Task = this.sequelize.define('Task', { done: DataTypes.BOOLEAN });

        Company.hasMany(User, { as: 'users' });
        User.hasMany(Project, { as: 'projects' });
        User.hasMany(Task, { as: 'tasks' });

        await this.sequelize.sync({ force: true });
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
        });

        const tasksByUser = Object.fromEntries(
          company.users.map((user: any) => [user.id, user.tasks.map((task: any) => task.done)]),
        );
        expect(tasksByUser).to.deep.equal({ 1: [true, true], 2: [true] });
      });

      it('should order a limited separate include by an attribute that is not selected', async function () {
        const User = this.sequelize.define('User', {});
        const Task = this.sequelize.define('Task', { position: DataTypes.INTEGER });

        User.hasMany(Task, { as: 'tasks' });

        await this.sequelize.sync({ force: true });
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
        });

        expect(user.tasks.map((task: any) => task.id)).to.deep.equal([3, 2]);
      });

      it('should apply the limit of a separate include to its rows, not to the rows of its own includes', async function () {
        const Company = this.sequelize.define('Company', {});
        const User = this.sequelize.define('User', {});
        const Task = this.sequelize.define('Task', {});

        Company.hasMany(User, { as: 'users' });
        User.hasMany(Task, { as: 'tasks' });

        await this.sequelize.sync({ force: true });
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
        });

        expect(company.users.map((user: any) => [user.id, user.tasks.length])).to.deep.equal([
          [1, 3],
          [2, 1],
        ]);
      });

      it('should apply the limit of a separate include after filtering on its required nested includes', async function () {
        const Company = this.sequelize.define('Company', {});
        const User = this.sequelize.define('User', {});
        const Task = this.sequelize.define('Task', {});
        const Step = this.sequelize.define('Step', {});

        Company.hasMany(User, { as: 'users' });
        User.hasMany(Task, { as: 'tasks' });
        Task.hasMany(Step, { as: 'steps' });

        await this.sequelize.sync({ force: true });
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

        const findUsers = async (nestedInclude: any) => {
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
          });

          return company.users.map((user: any) => [user.id, user.tasks.length]);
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

      it('does not modify values that look like the placeholder used for grouped limits', async function () {
        const User = this.sequelize.define('User', {});
        const Task = this.sequelize.define('Task', {});
        User.Tasks = User.hasMany(Task, { as: 'tasks' });

        await this.sequelize.sync({ force: true });
        await User.bulkCreate([{ id: 1 }, { id: 2 }]);
        await Task.bulkCreate([{ userId: 1 }, { userId: 1 }, { userId: 1 }, { userId: 2 }]);

        const placeholderLookalike = '"$PLACEHOLDER$" = true';
        const users = await User.findAll({
          include: [
            {
              association: User.Tasks,
              separate: true,
              limit: 2,
              attributes: ['id', 'userId', [sql`${placeholderLookalike}`, 'marker']],
            },
          ],
          order: [['id', 'ASC']],
        });

        expect(users.map((user: any) => user.tasks.length)).to.deep.equal([2, 1]);
        for (const user of users) {
          for (const task of user.tasks) {
            expect(task.get('marker')).to.equal(placeholderLookalike);
          }
        }
      });
    });
  });
}

describe(Support.getTestDialectTeaser('separate belongsToMany'), () => {
  beforeEach(async function () {
    const User = this.sequelize.define('User', {
      code: { type: DataTypes.STRING, unique: true, columnName: 'user_code' },
    });
    const Project = this.sequelize.define('Project', {
      position: { type: DataTypes.INTEGER, columnName: 'sort_order' },
      title: DataTypes.STRING,
    });
    const Membership = this.sequelize.define(
      'Membership',
      {
        role: DataTypes.STRING,
      },
      { paranoid: true },
    );
    const Task = this.sequelize.define('Task', {});
    this.projects = User.belongsToMany(Project, {
      through: Membership,
      sourceKey: 'code',
      foreignKey: { name: 'member', columnName: 'member_code' },
      otherKey: { name: 'projectKey', columnName: 'project_id' },
      as: 'projects',
    });
    Project.hasMany(Task, { as: 'tasks' });
    this.User = User;
    this.Membership = Membership;
    await this.sequelize.sync({ force: true });
    await User.bulkCreate([{ code: 'a' }, { code: 'b' }, { code: 'c' }]);
    await Project.bulkCreate([
      { id: 1, title: 'first', position: 2 },
      { id: 2, title: 'second', position: 1 },
      { id: 3, title: 'third', position: 3 },
    ]);
    await Membership.bulkCreate([
      { member: 'a', projectKey: 1, role: 'owner' },
      { member: 'a', projectKey: 2, role: 'member' },
      { member: 'a', projectKey: 3, role: 'member' },
      { member: 'b', projectKey: 1, role: 'member' },
      { member: 'b', projectKey: 3, role: 'owner' },
    ]);
    await Task.bulkCreate([{ projectId: 1 }, { projectId: 1 }, { projectId: 2 }]);
  });

  it('respects a scoped target and a separate association nested under the same through alias', async function () {
    const Project = this.projects.target;
    Project.addScope('visible', { where: { title: ['first', 'second'] } });
    const user = await this.User.findOne({
      where: { code: 'b' },
      include: [
        {
          association: this.projects,
          model: Project.withScope('visible'),
          separate: true,
          include: [
            {
              association: this.projects.pairedWith,
              separate: true,
              order: ['code'],
              through: { attributes: ['role'] },
            },
          ],
        },
      ],
    });

    expect(user.projects.map((p: any) => p.id)).to.deep.equal([1]);
    const [project] = user.projects;
    expect(project.Membership.role).to.equal('member');
    expect(project.users.map((u: any) => [u.code, u.Membership.role])).to.deep.equal([
      ['a', 'owner'],
      ['b', 'member'],
    ]);
  });

  if (current.dialect.supports.transactions) {
    it('uses the parent transaction and the paranoid option on the through table', async function () {
      const transaction = await this.sequelize.startUnmanagedTransaction();
      try {
        await this.Membership.destroy({ where: { projectKey: 1 }, transaction });
        const find = async (paranoid: boolean) =>
          this.User.findAll({
            transaction,
            include: [
              {
                association: this.projects,
                separate: true,
                limit: 1,
                order: ['id'],
                through: { paranoid },
              },
            ],
            order: ['code'],
          });
        const active = await find(true);
        const all = await find(false);
        expect(active.map((u: any) => u.projects.map((p: any) => p.id))).to.deep.equal([
          [2],
          [3],
          [],
        ]);
        expect(all.map((u: any) => u.projects.map((p: any) => p.id))).to.deep.equal([[1], [1], []]);
      } finally {
        await transaction.rollback();
      }
    });
  }

  it('loads distinct through rows for shared targets in one extra query', async function () {
    const logging = sinon.spy();
    const users = await this.User.findAll({
      attributes: ['id'],
      include: [{ association: this.projects, separate: true, order: ['id'] }],
      order: ['code'],
      logging,
    });

    expect(logging).to.have.been.calledTwice;
    expect(
      users.map((user: any) => user.projects.map((p: any) => [p.id, p.Membership.role])),
    ).to.deep.equal([
      [
        [1, 'owner'],
        [2, 'member'],
        [3, 'member'],
      ],
      [
        [1, 'member'],
        [3, 'owner'],
      ],
      [],
    ]);
    expect(users[0].projects[0]).not.to.equal(users[1].projects[0]);
    expect(users[0].projects[0].Membership).to.be.instanceOf(this.Membership);
  });

  it('pages each parent before joining nested rows and respects projections', async function () {
    const logging = sinon.spy();
    const users = await this.User.findAll({
      include: [
        {
          association: this.projects,
          attributes: ['title'],
          through: { as: 'link', attributes: ['role'] },
          order: [['position', 'DESC']],
          limit: 1,
          offset: 1,
          include: ['tasks'],
        },
      ],
      order: ['code'],
      logging,
      minifyAliases: true,
    });

    expect(logging).to.have.been.calledTwice;
    expect(
      users.map((user: any) =>
        user.projects.map((p: any) => ({ ...p.toJSON(), tasks: p.tasks.length })),
      ),
    ).to.deep.equal([
      [{ title: 'first', link: { role: 'owner' }, tasks: 2 }],
      [{ title: 'first', link: { role: 'member' }, tasks: 2 }],
      [],
    ]);
  });

  it('filters targets and links before applying offset alone, hiding empty through attributes', async function () {
    const users = await this.User.findAll({
      include: [
        {
          association: this.projects,
          separate: true,
          offset: 1,
          where: { title: ['second', 'third'] },
          through: { attributes: [], where: { role: 'member' } },
          order: ['id'],
        },
      ],
      order: ['code'],
    });

    expect(users.map((user: any) => user.projects.map((p: any) => p.id))).to.deep.equal([
      [3],
      [],
      [],
    ]);
    expect(users[0].projects[0]).not.to.have.property('Membership');
  });

  it('applies required child filters before limiting each parent', async function () {
    const users = await this.User.findAll({
      include: [
        {
          association: this.projects,
          separate: true,
          limit: 1,
          order: [['position', 'DESC']],
          include: [{ association: 'tasks', required: true }],
        },
      ],
      order: ['code'],
    });

    expect(
      users.map((user: any) => user.projects.map((p: any) => [p.id, p.tasks.length])),
    ).to.deep.equal([[[1, 2]], [[1, 2]], []]);
  });
});

describe(Support.getTestDialectTeaser('belongsToMany source keys'), () => {
  it('uses the referenced column and custom join conditions before paging', async function () {
    const User = this.sequelize.define('User', {});
    const Project = this.sequelize.define('Project', {});
    const Owner = this.sequelize.define('Owner', {
      code: { type: DataTypes.STRING, unique: true, columnName: 'owner_code' },
    });
    const projects = User.belongsToMany(Project, { through: 'Membership' });
    const owner = Project.belongsTo(Owner, { as: 'owner', targetKey: 'code', foreignKey: 'code' });
    await this.sequelize.sync({ force: true });
    const user = await User.create({});
    await Owner.bulkCreate([
      { id: 1, code: 'a' },
      { id: 2, code: 'b' },
    ]);
    await user.addProjects(
      await Project.bulkCreate([
        { id: 1, code: 'a' },
        { id: 2, code: 'b' },
      ]),
    );

    const page = async (on?: any) => {
      const row = await User.findOne({
        include: [
          {
            association: projects,
            limit: 1,
            order: ['id'],
            include: [{ association: owner, required: true, on }],
          },
        ],
      });

      return row.projects.map((project: any) => project.id);
    };

    expect(await page()).to.deep.equal([1]);
    expect(await page({ code: sql.col('Project.code'), id: 2 })).to.deep.equal([2]);
  });

  it('groups by the real foreign key even if excluded or aliased', async function () {
    const User = this.sequelize.define('User', {});
    const Project = this.sequelize.define('Project', {});
    const Link = this.sequelize.define('Link', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
      other: DataTypes.INTEGER,
    });
    const projects = User.belongsToMany(Project, {
      through: Link,
      foreignKey: { name: 'userId', columnName: 'user_id' },
      otherKey: 'projectId',
    });
    await this.sequelize.sync({ force: true });
    const users = await User.bulkCreate([{ id: 1 }, { id: 2 }]);
    await Project.bulkCreate([{ id: 1 }, { id: 2 }]);
    await Link.bulkCreate([
      { id: 11, userId: 1, projectId: 1, other: 2 },
      { id: 12, userId: 2, projectId: 2, other: 1 },
    ]);

    const map = await projects.get(users, { joinTableAttributes: { exclude: ['userId'] } });
    expect(map.get(1)[0].id).to.equal(1);
    expect(map.get(1)[0].Link.toJSON()).not.to.have.property('userId');
    const rows = await User.findAll({
      order: ['id'],
      include: [
        { association: projects, limit: 1, through: { attributes: [['other', 'userId']] } },
      ],
    });
    expect(
      rows.map((row: any) => row.projects.map((p: any) => [p.id, p.Link.toJSON()])),
    ).to.deep.equal([[[1, { userId: 2 }]], [[2, { userId: 1 }]]]);
  });

  it('keeps the real source key when projections rename or replace it', async function () {
    const User = this.sequelize.define('User', {
      code: { type: DataTypes.STRING, unique: true },
      other: DataTypes.STRING,
    });
    const Project = this.sequelize.define('Project', {});
    const projects = User.belongsToMany(Project, { through: 'Link', sourceKey: 'code' });
    await this.sequelize.sync({ force: true });
    const [a, b] = await User.bulkCreate([
      { code: 'a', other: 'b' },
      { code: 'b', other: 'a' },
    ]);
    await a.addProject(await Project.create({ id: 1 }));
    await b.addProject(await Project.create({ id: 2 }));
    const rows = await User.findAll({
      attributes: ['id', ['other', 'code'], ['code', 'original']],
      include: [{ association: projects, separate: true }],
      order: ['id'],
    });

    expect(rows.map((u: any) => [u.code, u.get('original'), u.projects[0].id])).to.deep.equal([
      ['b', 'a', 1],
      ['a', 'b', 2],
    ]);
  });

  it('preserves the association name for single-source getters', async function () {
    const User = this.sequelize.define('User', {});
    const Project = this.sequelize.define('Project', {});
    const projects = User.belongsToMany(Project, { through: 'Link' });
    await this.sequelize.sync({ force: true });
    const user = await User.create({});
    await user.addProject(await Project.create({}));
    const [project] = await user.getProjects({ through: { as: 'custom' } });
    expect(project.toJSON()).to.have.property(projects.fromTargetToThroughOne.as);
  });

  it('populates every equivalent date key without duplicating its targets', async function () {
    const User = this.sequelize.define('User', { id: { type: DataTypes.DATE, primaryKey: true } });
    const Project = this.sequelize.define('Project', {});
    const projects = User.belongsToMany(Project, { through: 'Membership' });
    await this.sequelize.sync({ force: true });
    const user = await User.create({ id: new Date(123_456_000) });
    await user.addProject(await Project.create({ id: 1 }));
    const copy = await User.findOne();
    const map = await projects.get([user, copy, user], { limit: 2 });
    expect(map.get(user.id).map((p: any) => p.id)).to.deep.equal([1]);
    expect(map.get(copy.id).map((p: any) => p.id)).to.deep.equal([1]);
  });

  if (current.dialect.supports.dataTypes.BIGINT) {
    it('matches bigint input with the database representation', async function () {
      const User = this.sequelize.define('User', {
        id: { type: DataTypes.BIGINT, primaryKey: true },
      });
      const Project = this.sequelize.define('Project', {});
      const projects = User.belongsToMany(Project, { through: 'Membership' });
      await this.sequelize.sync({ force: true });
      const user = await User.create({ id: '1' });
      await user.addProject(await Project.create({ id: 1 }));
      const map = await projects.get([User.build({ id: 1n }), user]);
      expect(map.get(1n).map((p: any) => p.id)).to.deep.equal([1]);
      expect(map.get(user.id).map((p: any) => p.id)).to.deep.equal([1]);
    });
  }
});
