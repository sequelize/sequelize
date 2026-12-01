import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, sequelize } from '../../support';

// findAll only runs each find hook when something listens to it (on the model or on the Sequelize
// instance). These tests pin down that every listener still runs, at the same point, with the same arguments.
const findHooks = [
  'beforeFind',
  'beforeFindAfterExpandIncludeAll',
  'beforeFindAfterOptions',
  'afterFind',
] as const;

describe('Model.findAll hooks', () => {
  const vars = beforeAll2(() => {
    sequelize.removeAllModels();

    const User = sequelize.define('User', { name: DataTypes.STRING }, { timestamps: false });
    const Task = sequelize.define('Task', { title: DataTypes.STRING }, { timestamps: false });
    User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });

    return { User, Task };
  });

  let selectStub: sinon.SinonStub;

  beforeEach(() => {
    selectStub = sinon.stub(sequelize.queryInterface, 'select').resolves([]);
  });

  afterEach(() => {
    sinon.restore();
    vars.User.hooks.removeAllListeners();
    sequelize.hooks.removeAllListeners();
  });

  for (const hookName of findHooks) {
    it(`runs a model listener of ${hookName}`, async () => {
      const { User } = vars;
      const listener = sinon.spy();
      User.hooks.addListener(hookName, listener);

      await User.findAll({ where: { name: 'a' } });

      expect(listener.calledOnce).to.equal(true);
      const options = listener.firstCall.args.at(-1);
      expect(options.where).to.deep.equal({ name: 'a' });
      if (hookName === 'afterFind') {
        expect(listener.firstCall.args[0]).to.deep.equal([]);
      }
    });

    it(`runs a Sequelize instance listener of ${hookName}`, async () => {
      const { User } = vars;
      const listener = sinon.spy();
      sequelize.hooks.addListener(hookName, listener);

      await User.findAll({});

      expect(listener.calledOnce).to.equal(true);
    });

    it(`does not run ${hookName} when hooks is false`, async () => {
      const { User } = vars;
      const modelListener = sinon.spy();
      const instanceListener = sinon.spy();
      User.hooks.addListener(hookName, modelListener);
      sequelize.hooks.addListener(hookName, instanceListener);

      // @ts-expect-error -- findAll accepts `hooks: false` at runtime, FindOptions does not declare it
      await User.findAll({ hooks: false });

      expect(modelListener.called).to.equal(false);
      expect(instanceListener.called).to.equal(false);
    });
  }

  it('runs the hooks in order, model listeners before instance listeners', async () => {
    const { User } = vars;
    const calls: string[] = [];
    for (const hookName of findHooks) {
      User.hooks.addListener(hookName, () => {
        calls.push(`model:${hookName}`);
      });
      sequelize.hooks.addListener(hookName, () => {
        calls.push(`instance:${hookName}`);
      });
    }

    await User.findAll({});

    expect(calls).to.deep.equal(
      findHooks.flatMap(hookName => [`model:${hookName}`, `instance:${hookName}`]),
    );
  });

  it('still conforms an include added by beforeFind', async () => {
    const { User, Task } = vars;
    User.hooks.addListener('beforeFind', options => {
      options.include = [{ association: 'tasks' }];
    });

    await User.findAll({});

    const selectOptions = selectStub.firstCall.args[2];
    expect(selectOptions.include).to.have.length(1);
    expect(selectOptions.include[0].model).to.equal(Task);
    expect(selectOptions.include[0].as).to.equal('tasks');
    expect(selectOptions.hasJoin).to.equal(true);
  });

  it('runs a listener that another hook of the same find added', async () => {
    const { User } = vars;
    const afterFind = sinon.spy();
    User.hooks.addListener('beforeFind', () => {
      User.hooks.addListener('afterFind', afterFind);
    });

    await User.findAll({});

    expect(afterFind.calledOnce).to.equal(true);
  });

  it('lets beforeFindAfterOptions change the query options', async () => {
    const { User } = vars;
    User.hooks.addListener('beforeFindAfterOptions', options => {
      options.limit = 3;
    });

    await User.findAll({});

    expect(selectStub.firstCall.args[2].limit).to.equal(3);
  });

  it('does not dispatch the find hooks that have no listener', async () => {
    const { User } = vars;
    const modelRuns = sinon.spy(User.hooks, 'runAsync');
    const instanceRuns = sinon.spy(sequelize.hooks, 'runAsync');

    await User.findAll({ where: { name: 'a' }, include: [{ association: 'tasks' }] });

    const dispatched = [...modelRuns.getCalls(), ...instanceRuns.getCalls()].map(
      call => call.args[0],
    );
    for (const hookName of findHooks) {
      expect(dispatched, hookName).not.to.include(hookName);
    }
  });

  it('only dispatches the find hook that has a listener', async () => {
    const { User } = vars;
    User.hooks.addListener('beforeFind', () => {});
    const modelRuns = sinon.spy(User.hooks, 'runAsync');

    await User.findAll({ where: { name: 'a' } });

    const dispatched = modelRuns.getCalls().map(call => call.args[0]);
    expect(
      dispatched.filter(name => (findHooks as readonly string[]).includes(name)),
    ).to.deep.equal(['beforeFind']);
  });

  it('works without any listener', async () => {
    const { User } = vars;

    const result = await User.findAll({
      where: { name: 'a' },
      include: [{ association: 'tasks' }],
    });

    expect(result).to.deep.equal([]);
    expect(selectStub.calledOnce).to.equal(true);
  });
});
