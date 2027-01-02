import { DataTypes, QueryError } from '@sequelize/core';
import { Logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import { expect } from 'chai';
import type { SinonSpy, SinonStub } from 'sinon';
import sinon from 'sinon';
import { beforeAll2, expectsql, sequelize } from '../../support.js';

// _warnOnInvalidOptions is a private method that is not part of the typings
interface PrivateModelStatic {
  _warnOnInvalidOptions(options: object): void;
}

describe('Model._warnOnInvalidOptions', () => {
  let loggerSpy: SinonSpy;
  beforeEach(() => {
    loggerSpy = sinon.spy(Logger.prototype, 'warn');
  });

  afterEach(() => {
    loggerSpy.restore();
  });

  it('Warns the user if they use a model attribute without a where clause', () => {
    const User = sequelize.define('User', { firstName: 'string' });
    (User as unknown as PrivateModelStatic)._warnOnInvalidOptions({
      firstName: 12,
      order: [],
    });
    const expectedError =
      'Model attributes (firstName) passed into finder method options of model User, but the options.where object is empty. Did you forget to use options.where?';
    expect(loggerSpy.calledWith(expectedError)).to.equal(true);
  });

  it('Does not warn the user if they use a model attribute without a where clause that shares its name with a query option', () => {
    const User = sequelize.define('User', { order: 'string' });
    (User as unknown as PrivateModelStatic)._warnOnInvalidOptions({ order: [] });
    expect(loggerSpy.called).to.equal(false);
  });

  it('Does not warn the user if they use a model attribute without a where clause that shares its name with the useMaster option', () => {
    const User = sequelize.define('User', { useMaster: 'boolean' });
    (User as unknown as PrivateModelStatic)._warnOnInvalidOptions({ useMaster: true });
    expect(loggerSpy.called).to.equal(false);
  });

  it('Does not warn the user if they use a model attribute without a where clause that shares its name with the model or connection option', () => {
    const User = sequelize.define('User', { model: 'string', connection: 'string' });
    (User as unknown as PrivateModelStatic)._warnOnInvalidOptions({
      model: User,
      connection: {},
    });
    expect(loggerSpy.called).to.equal(false);
  });

  it('Does not warn the user if they use a model attribute without a where clause that shares its name with a raw query option', () => {
    const User = sequelize.define('User', {
      replacements: 'string',
      bind: 'string',
      retry: 'string',
      nest: 'boolean',
      instance: 'string',
      mapToModel: 'boolean',
      fieldMap: 'string',
      supportsSearchPath: 'boolean',
    });
    (User as unknown as PrivateModelStatic)._warnOnInvalidOptions({
      replacements: {},
      bind: {},
      retry: { max: 1 },
      nest: true,
      instance: null,
      mapToModel: true,
      fieldMap: {},
      supportsSearchPath: false,
    });
    expect(loggerSpy.called).to.equal(false);
  });

  it('Does not warn the user if they use valid query options', () => {
    const User = sequelize.define('User', { order: 'string' });
    (User as unknown as PrivateModelStatic)._warnOnInvalidOptions({
      where: { order: 1 },
      order: [],
    });
    expect(loggerSpy.called).to.equal(false);
  });

  it('Warns the user when findAll receives a model attribute without a where clause', async () => {
    const User = sequelize.define('User', { firstName: 'string' });
    const selectStub = sinon.stub(sequelize.queryInterface, 'select').resolves([]);
    try {
      await User.findAll({ firstName: 12 } as any);
    } finally {
      selectStub.restore();
    }

    const expectedError =
      'Model attributes (firstName) passed into finder method options of model User, but the options.where object is empty. Did you forget to use options.where?';
    expect(loggerSpy.calledWith(expectedError)).to.equal(true);
  });
});

describe('Model.findAll', () => {
  const vars = beforeAll2(() => {
    const MyModel = sequelize.define(
      'MyModel',
      {
        name: DataTypes.STRING,
      },
      { timestamps: false },
    );

    return { MyModel };
  });

  let stub: SinonStub;
  let _warnOnInvalidOptionsStub: SinonStub;
  before(() => {
    const { MyModel } = vars;

    stub = sinon.stub(sequelize.queryInterface, 'select').resolves([]);
    _warnOnInvalidOptionsStub = sinon.stub(
      MyModel as unknown as PrivateModelStatic,
      '_warnOnInvalidOptions',
    );
  });

  beforeEach(() => {
    stub.resetHistory();
    _warnOnInvalidOptionsStub.resetHistory();
  });

  after(() => {
    stub.restore();
    _warnOnInvalidOptionsStub.restore();
  });

  describe('handles input validation', () => {
    it('calls _warnOnInvalidOptions', async () => {
      const { MyModel } = vars;

      await MyModel.findAll();
      expect(_warnOnInvalidOptionsStub.calledOnce).to.equal(true);
    });

    it('Throws an error when the attributes option is formatted incorrectly', async () => {
      const { MyModel } = vars;

      // @ts-expect-error -- testing that an invalid attributes option is rejected
      await expect(MyModel.findAll({ attributes: 'name' })).to.be.rejectedWith(QueryError);
    });
  });

  describe('attributes include / exclude', () => {
    it('allows me to include additional attributes', async () => {
      const { MyModel } = vars;

      await MyModel.findAll({
        attributes: {
          include: ['foobar'],
        },
      });

      expect(stub.getCall(0).args[2].attributes).to.deep.equal(['id', 'name', 'foobar']);
    });

    it('allows me to exclude attributes', async () => {
      const { MyModel } = vars;

      await MyModel.findAll({
        attributes: {
          exclude: ['name'],
        },
      });

      expect(stub.getCall(0).args[2].attributes).to.deep.equal(['id']);
    });

    it('include takes precendence over exclude', async () => {
      const { MyModel } = vars;

      await MyModel.findAll({
        attributes: {
          exclude: ['name'],
          include: ['name'],
        },
      });

      expect(stub.getCall(0).args[2].attributes).to.deep.equal(['id', 'name']);
    });

    it('works for models without PK #4607', async () => {
      const MyModel = sequelize.define('model', {}, { timestamps: false });
      const Foo = sequelize.define('foo');
      MyModel.hasOne(Foo);

      MyModel.removeAttribute('id');

      await MyModel.findAll({
        attributes: {
          include: ['name'],
        },
        include: [Foo],
      });

      expect(stub.getCall(0).args[2].attributes).to.deep.equal(['name']);
    });
  });
});

describe('Model.findAll with another value under the name of a key', () => {
  const vars = beforeAll2(() => {
    const User = sequelize.define('User', { level: DataTypes.INTEGER }, { timestamps: false });
    const Task = sequelize.define('Task', { priority: DataTypes.INTEGER }, { timestamps: false });
    User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });

    return { User };
  });

  let stub: SinonStub;
  beforeEach(() => {
    stub = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
  });

  afterEach(() => {
    stub.restore();
  });

  it('selects the key under an alias', async () => {
    await vars.User.findAll({
      attributes: [['level', 'id']],
      include: [{ association: 'tasks', attributes: [['priority', 'id']] }],
      limit: 1,
    });

    const getExpectedSql = (limit: string, as = 'AS') => `
      SELECT [User].*, [tasks].[priority] AS [tasks.id], [tasks].[id] AS [tasks.row_key_1]
      FROM (
        SELECT [User].[level] AS [id], [User].[id] AS [row_key_1]
        FROM [Users] ${as} [User]
        ORDER BY [User].[id] ${limit}
      ) ${as} [User]
      LEFT OUTER JOIN [Tasks] ${as} [tasks] ON [User].[row_key_1] = [tasks].[userId];
    `;

    expectsql(stub.firstCall.args[0], {
      default: getExpectedSql('LIMIT 1'),
      mssql: getExpectedSql('OFFSET 0 ROWS FETCH NEXT 1 ROWS ONLY'),
      'db2 ibmi': getExpectedSql('FETCH NEXT 1 ROWS ONLY'),
      oracle: getExpectedSql('OFFSET 0 ROWS FETCH NEXT 1 ROWS ONLY', '').replaceAll(/[[\]]/g, '"'),
    });
  });

  it('does not select the key in a grouped query if it is not part of the group', async () => {
    await vars.User.findAll({
      attributes: [['level', 'id']],
      include: [{ association: 'tasks', attributes: [] }],
      group: ['User.level'],
    });

    expect(stub.firstCall.args[0]).not.to.include('row_key');
  });
});
