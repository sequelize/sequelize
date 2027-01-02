import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, sequelize } from '../../support.js';

// Model hooks are forwarded to the Sequelize instance's hooks only when the instance has a listener for
// them. These tests pin down that every find hook listener still runs, at the same point, with the same
// arguments, and cover the forward itself.
const findHooks = [
  'beforeFind',
  'beforeFindAfterExpandIncludeAll',
  'beforeFindAfterOptions',
  'afterFind',
] as const;

describe('Model.findAll hooks', () => {
  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'FindAllHooksUser',
      { name: DataTypes.STRING },
      { timestamps: false },
    );
    const Task = sequelize.define(
      'FindAllHooksTask',
      { title: DataTypes.STRING },
      { timestamps: false },
    );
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
      // a plain association name: only the _conformIncludes that runs after beforeFind turns it into an include
      options.include = 'tasks';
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

  it('does not forward the find hooks to the Sequelize instance when it has no listener', async () => {
    const { User } = vars;
    User.hooks.addListener('beforeFind', () => {});
    const instanceRuns = sinon.spy(sequelize.hooks, 'runAsync');

    await User.findAll({ where: { name: 'a' }, include: [{ association: 'tasks' }] });

    expect(instanceRuns.called).to.equal(false);
  });

  it('only forwards the hook that has a listener on the Sequelize instance', async () => {
    const { User } = vars;
    sequelize.hooks.addListener('afterFind', () => {});
    const instanceRuns = sinon.spy(sequelize.hooks, 'runAsync');

    await User.findAll({ where: { name: 'a' } });

    expect(instanceRuns.getCalls().map(call => call.args[0])).to.deep.equal(['afterFind']);
  });

  it('keeps sending the COUNT of findAndCountAll before its SELECT', async () => {
    const { User } = vars;
    const queries: string[] = [];
    selectStub.callsFake(async () => {
      queries.push('select');

      return [];
    });
    sinon.stub(sequelize.queryInterface, 'rawSelect').callsFake(async () => {
      queries.push('count');

      // rawSelect is typed for a list of values, count reads a single number
      return 0 as unknown as string[];
    });

    await User.findAndCountAll({});

    expect(queries).to.deep.equal(['count', 'select']);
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

describe('Model hooks forwarded to the Sequelize instance', () => {
  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'ModelHooksForwardUser',
      { name: DataTypes.STRING },
      { timestamps: false },
    );

    return { User };
  });

  afterEach(() => {
    sinon.restore();
    vars.User.hooks.removeAllListeners();
    sequelize.hooks.removeAllListeners();
  });

  it('forwards any model hook to an instance listener, after the model listeners', async () => {
    const { User } = vars;
    const calls: string[] = [];
    const user = User.build({ name: 'a' });
    User.hooks.addListener('beforeCreate', () => {
      calls.push('model');
    });
    sequelize.hooks.addListener('beforeCreate', (instance, options) => {
      expect(instance).to.equal(user);
      expect(options).to.deep.equal({ x: 1 });
      calls.push('instance');
    });

    // @ts-expect-error -- not a full CreateOptions, the listener only checks it is passed through
    await User.hooks.runAsync('beforeCreate', user, { x: 1 });

    expect(calls).to.deep.equal(['model', 'instance']);
  });

  it('does not run the instance hooks when the instance has no listener', async () => {
    const { User } = vars;
    const instanceRuns = sinon.spy(sequelize.hooks, 'runAsync');
    const listener = sinon.spy();
    User.hooks.addListener('beforeCount', listener);

    await User.hooks.runAsync('beforeCount', {});

    expect(listener.calledOnce).to.equal(true);
    expect(instanceRuns.called).to.equal(false);
  });

  it('forwards to an instance listener added by a model listener of the same hook', async () => {
    const { User } = vars;
    const instanceListener = sinon.spy();
    User.hooks.addListener('beforeCount', () => {
      sequelize.hooks.addListener('beforeCount', instanceListener);
    });

    await User.hooks.runAsync('beforeCount', {});

    expect(instanceListener.calledOnce).to.equal(true);
  });

  it('waits for an async instance listener', async () => {
    const { User } = vars;
    let done = false;
    sequelize.hooks.addListener('beforeCount', async () => {
      await new Promise(resolve => {
        setTimeout(resolve, 5);
      });
      done = true;
    });

    await User.hooks.runAsync('beforeCount', {});

    expect(done).to.equal(true);
  });

  it('rejects when an async instance listener throws', async () => {
    const { User } = vars;
    sequelize.hooks.addListener('beforeCount', async () => {
      throw new Error('instance listener failed');
    });

    await expect(User.hooks.runAsync('beforeCount', {})).to.be.rejectedWith(
      'instance listener failed',
    );
  });

  it('does not forward to an instance listener that was removed', async () => {
    const { User } = vars;
    const instanceListener = sinon.spy();
    const instanceRuns = sinon.spy(sequelize.hooks, 'runAsync');
    const remove = sequelize.hooks.addListener('beforeCount', instanceListener);
    remove();

    await User.hooks.runAsync('beforeCount', {});

    expect(instanceListener.called).to.equal(false);
    expect(instanceRuns.called).to.equal(false);
  });

  it('only forwards to the instance listeners of the hook that runs', async () => {
    const { User } = vars;
    const countListener = sinon.spy();
    const findListener = sinon.spy();
    sequelize.hooks.addListener('beforeCount', countListener);
    sequelize.hooks.addListener('beforeFind', findListener);

    await User.hooks.runAsync('beforeCount', {});

    expect(countListener.calledOnce).to.equal(true);
    expect(findListener.called).to.equal(false);
  });

  it('does not run the instance listener when a model listener throws first', async () => {
    const { User } = vars;
    const instanceListener = sinon.spy();
    User.hooks.addListener('beforeCount', () => {
      throw new Error('model listener failed');
    });
    sequelize.hooks.addListener('beforeCount', instanceListener);

    await expect(User.hooks.runAsync('beforeCount', {})).to.be.rejectedWith(
      'model listener failed',
    );
    expect(instanceListener.called).to.equal(false);
  });

  it('still rejects an unknown hook name', async () => {
    const { User } = vars;

    // @ts-expect-error -- not a model hook
    await expect(User.hooks.runAsync('notAHook')).to.be.rejectedWith(
      'does not support a hook named "notAHook"',
    );
  });

  it('runs a sync model hook without an instance listener', () => {
    const { User } = vars;
    const listener = sinon.spy();
    User.hooks.addListener('beforeDefinitionRefresh', listener);

    User.hooks.runSync('beforeDefinitionRefresh');

    expect(listener.calledOnce).to.equal(true);
  });

  it('throws where a sync model hook is run when an instance listener throws', () => {
    const { User } = vars;
    sequelize.hooks.addListener('beforeDefinitionRefresh', () => {
      throw new Error('instance listener failed');
    });

    expect(() => User.hooks.runSync('beforeDefinitionRefresh')).to.throw(
      'instance listener failed',
    );
  });
});
