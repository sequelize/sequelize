import type {
  BuildOptions,
  InferAttributes,
  InferCreationAttributes,
  SetOptions,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, sequelize } from '../../support.js';

// Rows built from query results (raw + comesFromDatabase) have their values assigned directly instead of
// going through `set(key, value)` once per attribute. These tests pin down that it behaves exactly like before.
// `comesFromDatabase` and `attributes` are internal build options: the select query passes them when it
// builds its results, they are not part of BuildOptions.
function fromDatabase(attributes?: string[]): BuildOptions {
  const options = { raw: true, isNewRecord: false, comesFromDatabase: true };

  return (attributes ? { ...options, attributes } : options) as BuildOptions;
}

// internal instance state read by these tests
function previousDataValues(instance: Model): object {
  return (instance as unknown as { _previousDataValues: object })._previousDataValues;
}

describe('Model.build from database rows', () => {
  const vars = beforeAll2(() => {
    const setterSpy = sinon.spy();

    const User = sequelize.define(
      'User',
      {
        id: { type: DataTypes.INTEGER, primaryKey: true },
        name: DataTypes.STRING,
        email: {
          type: DataTypes.STRING,
          set(value: string) {
            setterSpy(value);
            this.setDataValue('email', value.toLowerCase());
          },
        },
        nickname: {
          type: DataTypes.STRING,
          get() {
            const value = this.getDataValue('nickname');

            return value == null ? value : `@${value}`;
          },
        },
        isActive: DataTypes.BOOLEAN,
        createdAt: DataTypes.DATE,
        fullName: {
          type: DataTypes.VIRTUAL,
          get() {
            return `${this.getDataValue('name')}!`;
          },
        },
      },
      { timestamps: false },
    );

    const Task = sequelize.define(
      'Task',
      { id: { type: DataTypes.INTEGER, primaryKey: true }, title: DataTypes.STRING },
      { timestamps: false },
    );
    User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });

    return { User, Task, setterSpy };
  });

  beforeEach(() => {
    vars.setterSpy.resetHistory();
  });

  it('assigns the row values as they are', () => {
    const { User } = vars;
    const createdAt = new Date('2026-01-01T00:00:00Z');
    const row = {
      id: 1,
      name: 'Ada',
      email: 'ADA@EXAMPLE.COM',
      nickname: 'ada',
      isActive: true,
      createdAt,
    };

    const user = User.build(row, fromDatabase(Object.keys(row)));

    expect(user.dataValues).to.deep.equal(row);
    expect(user.get('createdAt')).to.equal(createdAt);
    expect(user.isNewRecord).to.equal(false);
  });

  it('does not call attribute setters (they already did not run for raw rows)', () => {
    const { User, setterSpy } = vars;

    const user = User.build({ id: 1, email: 'ADA@EXAMPLE.COM' }, fromDatabase(['id', 'email']));

    expect(setterSpy.called).to.equal(false);
    expect(user.getDataValue('email')).to.equal('ADA@EXAMPLE.COM');
  });

  it('still applies getters when reading', () => {
    const { User } = vars;

    const user = User.build(
      { id: 1, name: 'Ada', nickname: 'ada' },
      fromDatabase(['id', 'name', 'nickname']),
    );

    expect(user.get('nickname')).to.equal('@ada');
    expect(user.get('fullName')).to.equal('Ada!');
  });

  it('is not marked as changed, and previous values equal the row', () => {
    const { User } = vars;
    const row = { id: 1, name: 'Ada', isActive: false };

    const user = User.build(row, fromDatabase(Object.keys(row)));

    expect(user.changed()).to.equal(false);
    expect(user.previous()).to.deep.equal({});
    expect(previousDataValues(user)).to.deep.equal(row);
    expect(previousDataValues(user)).not.to.equal(user.dataValues);

    user.set('name', 'Grace');
    expect(user.changed()).to.deep.equal(['name']);
    expect(user.previous('name')).to.equal('Ada');
  });

  it('skips attributes whose value is undefined when attributes are listed', () => {
    const { User } = vars;

    const user = User.build({ id: 1, name: undefined }, fromDatabase(['id', 'name']));

    expect(Object.hasOwn(user.dataValues, 'name')).to.equal(false);
  });

  it('assigns every key, undefined included, when no attributes are listed', () => {
    const { User } = vars;

    const user = User.build({ id: 1, name: undefined, isActive: true }, fromDatabase());

    expect(Object.hasOwn(user.dataValues, 'name')).to.equal(true);
    expect(user.dataValues.isActive).to.equal(true);
  });

  it('only keeps the listed attributes and virtual attributes', () => {
    const { User } = vars;

    const user = User.build(
      { id: 1, name: 'Ada', unknown: 'x', fullName: 'kept' },
      fromDatabase(['id', 'name']),
    );

    expect(user.dataValues).to.deep.equal({ id: 1, name: 'Ada', fullName: 'kept' });
  });

  it('does not sanitize values (they come from the database already parsed)', () => {
    const { User } = vars;

    const user = User.build(
      { id: 1, createdAt: '2026-01-01 00:00:00+00' },
      fromDatabase(['id', 'createdAt']),
    );

    expect(user.getDataValue('createdAt')).to.equal('2026-01-01 00:00:00+00');
  });

  it('still sanitizes raw values that do not come from the database', () => {
    const { User } = vars;

    const user = User.build({ id: 1, createdAt: '2026-01-01T00:00:00Z' }, { raw: true });

    expect(user.getDataValue('createdAt')).to.deep.equal(new Date('2026-01-01T00:00:00Z'));
  });

  it('builds included associations as instances', () => {
    const { User, Task } = vars;

    const user = User.build(
      {
        id: 1,
        name: 'Ada',
        tasks: [
          { id: 10, title: 'a' },
          { id: 11, title: 'b' },
        ],
      },
      { ...fromDatabase(), include: [{ association: 'tasks' }] },
    );

    const tasks = user.get('tasks') as Array<InstanceType<typeof Task>>;
    expect(tasks).to.have.length(2);
    expect(tasks[0]).to.be.instanceOf(Task);
    expect(tasks[0].get('title')).to.equal('a');
    expect(tasks[0].isNewRecord).to.equal(false);
    expect(user.getDataValue('name')).to.equal('Ada');
  });

  it('builds the same instance as calling set per attribute', () => {
    const { User, Task } = vars;
    const row = {
      id: 7,
      name: 'Ada',
      email: 'X@Y.Z',
      nickname: 'n',
      isActive: null,
      createdAt: new Date(5),
      tasks: [
        { id: 10, title: 'a' },
        { id: 11, title: 'b' },
      ],
    };
    const include = [{ association: 'tasks' }];

    const direct = User.build(row, { ...fromDatabase(Object.keys(row)), include });

    // the old path: raw, not from the database, then mark it as persisted like the query would
    const perKey = User.build({}, { raw: true, isNewRecord: false, include });
    for (const [key, value] of Object.entries(row)) {
      // `comesFromDatabase` is an internal set option
      perKey.set(key, value, { raw: true, comesFromDatabase: true } as SetOptions);
    }

    const { tasks: directTasks, ...directValues } = direct.dataValues;
    const { tasks: perKeyTasks, ...perKeyValues } = perKey.dataValues;
    expect(directValues).to.deep.equal(perKeyValues);
    expect(direct.changed()).to.equal(false);

    // the include key goes through _setInclude on both paths
    expect(directTasks).to.have.length(2);
    expect(perKeyTasks).to.have.length(2);
    for (const [index, task] of (directTasks as Array<InstanceType<typeof Task>>).entries()) {
      const perKeyTask = (perKeyTasks as Array<InstanceType<typeof Task>>)[index];
      expect(task).to.be.instanceOf(Task);
      expect(perKeyTask).to.be.instanceOf(Task);
      expect(task.dataValues).to.deep.equal(perKeyTask.dataValues);
      expect(task.isNewRecord).to.equal(perKeyTask.isNewRecord);
    }
  });

  it('keeps calling Model.prototype.set when it is replaced after the class is defined', () => {
    const { User } = vars;
    const originalSet = Model.prototype.set;
    const keys: string[] = [];
    const replacement = function replacementSet(this: Model, key: any, value?: any, options?: any) {
      if (typeof key === 'string') {
        keys.push(key);
      }

      return Reflect.apply(originalSet, this, [key, value, options]);
    };

    Model.prototype.set = replacement as typeof originalSet;
    try {
      const user = User.build({ id: 1, name: 'Ada' }, fromDatabase(['id', 'name']));

      expect(keys).to.deep.equal(['id', 'name']);
      expect(user.get('name')).to.equal('Ada');
    } finally {
      Model.prototype.set = originalSet;
    }
  });

  describe('models that override set', () => {
    class OverridingUser extends Model<
      InferAttributes<OverridingUser>,
      InferCreationAttributes<OverridingUser>
    > {
      declare id: number;
      declare name: string | null;

      static calls: string[] = [];

      set(key: any, value?: any, options?: any): this {
        if (typeof key === 'string') {
          OverridingUser.calls.push(key);
        }

        return super.set(key, value, options);
      }
    }

    before(() => {
      OverridingUser.init(
        { id: { type: DataTypes.INTEGER, primaryKey: true }, name: DataTypes.STRING },
        { sequelize, timestamps: false },
      );
    });

    it('keeps calling the overridden set for every attribute', () => {
      OverridingUser.calls = [];

      const user = OverridingUser.build({ id: 1, name: 'Ada' }, fromDatabase(['id', 'name']));

      expect(OverridingUser.calls).to.deep.equal(['id', 'name']);
      expect(user.get('name')).to.equal('Ada');
    });
  });
});
