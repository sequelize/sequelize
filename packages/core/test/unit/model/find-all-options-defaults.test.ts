import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, sequelize } from '../../support';

// _warnOnInvalidOptions is a private method that is not part of the typings
type PrivateModelStatic = {
  _warnOnInvalidOptions(options: unknown, validColumnNames?: string[]): void;
};

describe('Model.findAll option defaults and checks', () => {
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
  });

  describe('hooks and model defaults', () => {
    it('runs hooks and sets the model when they are not given', async () => {
      const { User } = vars;
      const listener = sinon.spy();
      User.hooks.addListener('beforeFindAfterOptions', listener);

      await User.findAll({});

      expect(listener.calledOnce).to.equal(true);
      expect(selectStub.firstCall.args[2].hooks).to.equal(true);
      expect(selectStub.firstCall.args[2].model).to.equal(User);
    });

    for (const hooks of [false, null, 0, '']) {
      it(`keeps hooks: ${JSON.stringify(hooks)} and does not run hooks`, async () => {
        const { User } = vars;
        const listener = sinon.spy();
        User.hooks.addListener('beforeFindAfterOptions', listener);

        // `hooks` is accepted at runtime but not declared in FindOptions
        await User.findAll({ hooks } as any);

        expect(listener.called).to.equal(false);
        const select = sequelize.queryInterface.select as sinon.SinonStub;
        expect(select.firstCall.args[2].hooks).to.equal(hooks);
      });
    }

    it('keeps an explicit model', async () => {
      const { User, Task } = vars;

      await User.findAll({ model: Task } as any);

      expect(selectStub.firstCall.args[2].model).to.equal(Task);
    });
  });

  describe('primary key for de-duplication with includes', () => {
    it('adds the primary key to the attributes when an include is used', async () => {
      const { User } = vars;

      await User.findAll({ attributes: ['name'], include: [{ association: 'tasks' }] });

      expect(selectStub.firstCall.args[2].attributes).to.deep.equal(['id', 'name']);
    });

    it('does not add it twice', async () => {
      const { User } = vars;

      await User.findAll({ attributes: ['name', 'id'], include: [{ association: 'tasks' }] });

      expect(selectStub.firstCall.args[2].attributes).to.deep.equal(['name', 'id']);
    });

    it('does not add it for raw queries', async () => {
      const { User } = vars;

      await User.findAll({ attributes: ['name'], include: [{ association: 'tasks' }], raw: true });

      expect(selectStub.firstCall.args[2].attributes).to.deep.equal(['name']);
    });
  });

  describe('_warnOnInvalidOptions', () => {
    it('warns when model attributes are passed as options without a where', () => {
      const { User } = vars;
      const warn = sinon.stub(console, 'warn');

      (User as unknown as PrivateModelStatic)._warnOnInvalidOptions({ nickname: 'a' }, [
        'nickname',
      ]);

      expect(warn.calledOnce).to.equal(true);
      expect(String(warn.firstCall.args[0])).to.include('Model attributes (nickname)');
    });

    it('does not warn when there is a where', () => {
      const { User } = vars;
      const warn = sinon.stub(console, 'warn');

      (User as unknown as PrivateModelStatic)._warnOnInvalidOptions(
        { nickname: 'a', where: { name: 'b' } },
        ['nickname'],
      );

      expect(warn.called).to.equal(false);
    });

    it('ignores what is not a plain object', () => {
      const { User } = vars;
      const warn = sinon.stub(console, 'warn');

      (User as unknown as PrivateModelStatic)._warnOnInvalidOptions(undefined, ['name']);
      (User as unknown as PrivateModelStatic)._warnOnInvalidOptions(new Map(), ['name']);

      expect(warn.called).to.equal(false);
    });
  });

  describe('Sequelize#log options detection', () => {
    it('uses a trailing plain options object with its own logging', () => {
      const logging = sinon.spy();

      sequelize.log('SELECT 1', { logging });

      expect(logging.calledOnceWith('SELECT 1')).to.equal(true);
    });

    it('does not take a non-plain object with a logging property as options', () => {
      const logging = sinon.spy();

      class NotOptions {
        logging = logging;
      }

      sequelize.log('SELECT 1', new NotOptions());

      expect(logging.called).to.equal(false);
    });

    it('does not take a plain object without its own logging as options', () => {
      const logging = sinon.spy();
      const inherited = Object.create({ logging });

      sequelize.log('SELECT 1', inherited);

      expect(logging.called).to.equal(false);
    });
  });
});
