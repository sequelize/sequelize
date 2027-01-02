import { DataTypes, Model } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, sequelize } from '../../support.js';

// findAll loads `separate` includes after the main query (Model._findSeparate). When no include in the tree is
// separate it returns early; these tests pin down that both paths still behave the same.
describe('Model.findAll with separate includes', () => {
  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'FindSeparateUser',
      { name: DataTypes.STRING },
      { timestamps: false },
    );
    const Task = sequelize.define(
      'FindSeparateTask',
      { title: DataTypes.STRING },
      { timestamps: false },
    );
    const Comment = sequelize.define(
      'FindSeparateComment',
      { body: DataTypes.STRING },
      { timestamps: false },
    );

    const tasks = User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });
    const comments = Task.hasMany(Comment, { as: 'comments', foreignKey: 'taskId' });

    return { User, Task, Comment, tasks, comments };
  });

  afterEach(() => {
    sinon.restore();
  });

  function stubSelect(rows: Array<Record<string, unknown>>, include: object[]) {
    const { User } = vars;
    // `model` is an internal option: the select query passes it when building its results
    const buildOptions = { isNewRecord: false, raw: true, model: User, include };
    const built = User.bulkBuild(rows, buildOptions);

    return sinon.stub(sequelize.queryInterface, 'select').resolves(built);
  }

  it('does not load anything when no include is separate (nested includes too)', async () => {
    const { User, Task, Comment } = vars;
    const include = [{ association: 'tasks', include: [{ association: 'comments' }] }];
    stubSelect(
      [
        { id: 1, name: 'a', tasks: [{ id: 10, title: 't', comments: [{ id: 100, body: 'c' }] }] },
        { id: 2, name: 'b', tasks: [] },
      ],
      [{ model: Task, as: 'tasks', include: [{ model: Comment, as: 'comments' }] }],
    );
    const tasksGet = sinon.spy(vars.tasks, 'get');
    const commentsGet = sinon.spy(vars.comments, 'get');

    const users = await User.findAll({ include });

    expect(users).to.have.length(2);
    expect(tasksGet.called).to.equal(false);
    expect(commentsGet.called).to.equal(false);
    expect((users[0].get('tasks') as any[])[0].get('comments')).to.have.length(1);
  });

  it('does not walk down the include tree when no include is separate', async () => {
    const { User, Task, Comment } = vars;
    stubSelect(
      [{ id: 1, name: 'a', tasks: [{ id: 10, title: 't', comments: [{ id: 100, body: 'c' }] }] }],
      [{ model: Task, as: 'tasks', include: [{ model: Comment, as: 'comments' }] }],
    );
    // `_findSeparate` is internal
    const findSeparate = sinon.spy(
      Model as unknown as { _findSeparate(): unknown },
      '_findSeparate',
    );

    await User.findAll({
      include: [{ association: 'tasks', include: [{ association: 'comments' }] }],
    });

    // without the early return it is called again for the tasks, then for their comments
    expect(findSeparate.callCount).to.equal(1);
  });

  it('loads a top-level separate include', async () => {
    const { User, Task } = vars;
    stubSelect(
      [
        { id: 1, name: 'a' },
        { id: 2, name: 'b' },
      ],
      [],
    );
    const tasksGet = sinon
      .stub(vars.tasks, 'get')
      .resolves(new Map([[1, [Task.build({ id: 10, title: 't' }, { isNewRecord: false })]]]));

    const users = await User.findAll({ include: [{ association: 'tasks', separate: true }] });

    expect(tasksGet.calledOnce).to.equal(true);
    expect(tasksGet.firstCall.args[0]).to.deep.equal(users);
    expect((users[0].get('tasks') as any[]).map(task => task.get('title'))).to.deep.equal(['t']);
    expect(users[1].get('tasks')).to.equal(undefined);
  });

  it('loads a separate include nested under a non-separate one', async () => {
    const { User, Task, Comment } = vars;
    const include = [{ model: Task, as: 'tasks' }];
    stubSelect(
      [
        {
          id: 1,
          name: 'a',
          tasks: [
            { id: 10, title: 't1' },
            { id: 11, title: 't2' },
          ],
        },
        { id: 2, name: 'b', tasks: [{ id: 12, title: 't3' }] },
      ],
      include,
    );
    const commentsGet = sinon
      .stub(vars.comments, 'get')
      .resolves(new Map([[11, [Comment.build({ id: 100, body: 'c' }, { isNewRecord: false })]]]));

    const users = await User.findAll({
      include: [{ association: 'tasks', include: [{ association: 'comments', separate: true }] }],
    });

    expect(commentsGet.calledOnce).to.equal(true);
    // the nested separate include is loaded once, for the tasks of every user
    expect((commentsGet.firstCall.args[0] as any[]).map(task => task.get('id'))).to.deep.equal([
      10, 11, 12,
    ]);
    const tasks = users.flatMap(user => user.get('tasks') as any[]);
    expect(tasks.map(task => (task.get('comments') as any[] | undefined)?.length)).to.deep.equal([
      undefined,
      1,
      undefined,
    ]);
  });

  it('returns the results as they are for raw queries', async () => {
    const { User } = vars;
    const rows = [{ id: 1, name: 'a' }];
    sinon.stub(sequelize.queryInterface, 'select').resolves(rows);
    const tasksGet = sinon.spy(vars.tasks, 'get');

    const result = await User.findAll({
      include: [{ association: 'tasks', separate: true }],
      raw: true,
    });

    expect(result).to.equal(rows);
    expect(tasksGet.called).to.equal(false);
  });
});
