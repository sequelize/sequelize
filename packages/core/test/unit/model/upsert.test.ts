import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import type { SinonStub } from 'sinon';
import sinon from 'sinon';
import { beforeAll2, sequelize } from '../../support.js';

describe('Model.upsert', () => {
  if (!sequelize.dialect.supports.upserts) {
    return;
  }

  const vars = beforeAll2(() => {
    const User = sequelize.define('User', {
      name: DataTypes.STRING,
      virtualValue: {
        type: DataTypes.VIRTUAL,
        set(val) {
          this.set('value', val);
        },
        get() {
          return this.get('value');
        },
      },
      value: DataTypes.STRING,
      secretValue: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      createdAt: {
        type: DataTypes.DATE,
        field: 'created_at',
      },
    });

    const UserNoTime = sequelize.define(
      'UserNoTime',
      {
        name: DataTypes.STRING,
      },
      {
        timestamps: false,
      },
    );

    const UserUnderscored = sequelize.define(
      'UserUnderscored',
      {
        name: DataTypes.STRING,
      },
      {
        underscored: true,
      },
    );

    return { User, UserNoTime, UserUnderscored };
  });

  let query: SinonStub;
  let stub: SinonStub;
  beforeEach(() => {
    query = sinon.stub(sequelize, 'queryRaw').resolves();
    stub = sinon.stub(sequelize.queryInterface, 'upsert').resolves([vars.User.build(), true]);
  });

  afterEach(() => {
    query.restore();
    stub.restore();
  });

  it('skip validations for missing fields', async () => {
    await expect(
      vars.User.upsert({
        name: 'Grumpy Cat',
      }),
    ).to.be.fulfilled;
  });

  it('creates new record with correct field names', async () => {
    await vars.User.upsert({
      name: 'Young Cat',
      virtualValue: '999',
    });

    expect(Object.keys(stub.getCall(0).args[1])).to.deep.equal([
      'name',
      'value',
      'created_at',
      'updatedAt',
    ]);
  });

  it('creates new record with timestamps disabled', async () => {
    await vars.UserNoTime.upsert({
      name: 'Young Cat',
    });

    expect(Object.keys(stub.getCall(0).args[1])).to.deep.equal(['name']);
  });

  it('updates all changed fields by default', async () => {
    await vars.User.upsert({
      name: 'Old Cat',
      virtualValue: '111',
    });

    expect(Object.keys(stub.getCall(0).args[2])).to.deep.equal(['name', 'value', 'updatedAt']);
  });

  it('keeps the timestamps passed to it when their column names differ from their attribute names', async () => {
    const createdAt = new Date('2020-01-01T00:00:00.000Z');
    const updatedAt = new Date('2020-01-02T00:00:00.000Z');

    await vars.UserUnderscored.upsert({
      name: 'Old Cat',
      createdAt,
      updatedAt,
    });

    const insertValues = stub.getCall(0).args[1];
    const updateValues = stub.getCall(0).args[2];

    expect(insertValues.created_at).to.equal(createdAt);
    expect(insertValues.updated_at).to.equal(updatedAt);
    expect(updateValues.updated_at).to.equal(updatedAt);
  });

  it('fills in the timestamps when none are passed and their column names differ from their attribute names', async () => {
    const now = new Date('2020-01-03T00:00:00.000Z');
    const clock = sinon.useFakeTimers({ now, toFake: ['Date'] });

    try {
      await vars.UserUnderscored.upsert({
        name: 'Young Cat',
      });
    } finally {
      clock.restore();
    }

    const insertValues = stub.getCall(0).args[1];
    const updateValues = stub.getCall(0).args[2];

    expect(insertValues).to.deep.equal({ name: 'Young Cat', created_at: now, updated_at: now });
    expect(updateValues).to.deep.equal({ name: 'Young Cat', updated_at: now });
  });

  it('does not update the creation timestamp passed to it', async () => {
    const createdAt = new Date('2020-01-01T00:00:00.000Z');

    await vars.UserUnderscored.upsert({
      name: 'Old Cat',
      createdAt,
    });

    const insertValues = stub.getCall(0).args[1];
    const updateValues = stub.getCall(0).args[2];

    expect(insertValues.created_at).to.equal(createdAt);
    expect(Object.keys(updateValues)).to.deep.equal(['name', 'updated_at']);
  });

  it('updates the creation timestamp passed to it if it is listed in fields', async () => {
    const createdAt = new Date('2020-01-01T00:00:00.000Z');

    await vars.UserUnderscored.upsert(
      {
        name: 'Old Cat',
        createdAt,
      },
      { fields: ['name', 'createdAt'] },
    );

    const updateValues = stub.getCall(0).args[2];

    expect(updateValues.created_at).to.equal(createdAt);
  });

  it('does not add timestamps to the updated fields when timestamps are disabled', async () => {
    await vars.UserNoTime.upsert({
      name: 'Old Cat',
    });

    expect(Object.keys(stub.getCall(0).args[2])).to.deep.equal(['name']);
  });

  it('does not update the auto-increment key if it is null', async () => {
    await vars.UserNoTime.upsert({
      id: null,
      name: 'Old Cat',
    });

    expect(Object.keys(stub.getCall(0).args[2])).to.deep.equal(['name']);
  });

  it('uses beforeUpsert changes in insert and update values', async () => {
    const unhook = vars.User.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      values.name = 'Hooked Cat';
      values.virtualValue = '222';
    });

    try {
      await vars.User.upsert({ name: 'Old Cat', secretValue: 1 });
    } finally {
      unhook();
    }

    const [, insertValues, updateValues] = stub.getCall(0).args;
    expect(insertValues.name).to.equal('Hooked Cat');
    expect(insertValues.value).to.equal('222');
    expect(updateValues.name).to.equal('Hooked Cat');
    expect(updateValues.value).to.equal('222');
  });

  it('updates an attribute that beforeUpsert sets to its default value', async () => {
    const Cat = sequelize.define('Cat', {
      name: DataTypes.STRING,
      mood: { type: DataTypes.STRING, defaultValue: 'happy' },
    });
    stub.resolves([Cat.build(), true]);
    Cat.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      values.mood = 'happy';
    });

    await Cat.upsert({ name: 'Whiskers' });

    const [, insertValues, updateValues] = stub.getCall(0).args;
    expect(insertValues.mood).to.equal('happy');
    expect(updateValues.mood).to.equal('happy');
  });

  it('does not add beforeUpsert changes to explicitly configured update fields', async () => {
    const unhook = vars.User.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      values.name = 'Hooked Cat';
      values.virtualValue = '222';
    });

    try {
      await vars.User.upsert({ name: 'Old Cat', secretValue: 1 }, { fields: ['secretValue'] });
    } finally {
      unhook();
    }

    const [, insertValues, updateValues] = stub.getCall(0).args;
    expect(insertValues.name).to.equal('Hooked Cat');
    expect(insertValues.value).to.equal('222');
    expect(updateValues).not.to.have.property('name');
    expect(updateValues).not.to.have.property('value');
    expect(updateValues.secretValue).to.equal(1);
  });

  it('preserves primary key set on options.instance in beforeUpsert', async () => {
    const Item = sequelize.define('Item', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
      name: DataTypes.STRING,
    });
    stub.resolves([Item.build(), true]);
    const unhook = Item.hooks.addListener('beforeUpsert', (_values, options) => {
      const internalOptions = options as typeof options & { instance: typeof Item.prototype };
      internalOptions.instance.set('id', 42);
    });

    try {
      await Item.upsert({ name: 'Whiskers' });
    } finally {
      unhook();
    }

    const [, insertValues, updateValues] = stub.getCall(0).args;
    expect(insertValues.id).to.equal(42);
    expect(updateValues.id).to.equal(42);
  });

  it('replaces a primary key passed by the caller if beforeUpsert changes it', async () => {
    const Item = sequelize.define('Item', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
      name: DataTypes.STRING,
    });
    stub.resolves([Item.build(), true]);
    Item.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      values.id = 42;
    });

    await Item.upsert({ id: 1, name: 'Whiskers' });

    const [, insertValues, updateValues, where] = stub.getCall(0).args;
    expect(insertValues.id).to.equal(42);
    expect(updateValues.id).to.equal(42);
    expect(where).to.deep.equal({ id: 42 });
  });

  it('validates before beforeUpsert, so the hook does not receive invalid values', async () => {
    const hook = sinon.spy();
    const unhook = vars.User.hooks.addListener('beforeUpsert', hook);

    try {
      await expect(vars.User.upsert({ name: 'Old Cat', secretValue: 'not a number' })).to.be
        .rejected;
    } finally {
      unhook();
    }

    expect(hook).not.to.have.been.called;
    expect(stub).not.to.have.been.called;
  });

  it('validates again when beforeUpsert changes values', async () => {
    const unhook = vars.User.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      values.secretValue = 'not a number';
    });

    try {
      await expect(vars.User.upsert({ name: 'Old Cat', secretValue: 1 })).to.be.rejected;
    } finally {
      unhook();
    }

    expect(stub).not.to.have.been.called;
  });

  it('validates values changed by beforeUpsert that are not in options.fields', async () => {
    const unhook = vars.User.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      values.secretValue = 'not a number';
    });

    try {
      await expect(vars.User.upsert({ name: 'Old Cat' }, { fields: ['name'] })).to.be.rejected;
    } finally {
      unhook();
    }

    expect(stub).not.to.have.been.called;
  });

  it('validates values written by a setter that beforeUpsert triggers', async () => {
    const Item = sequelize.define('Item', {
      name: DataTypes.STRING,
      mail: { type: DataTypes.STRING, validate: { isEmail: true } },
      virtualMail: {
        type: DataTypes.VIRTUAL,
        set(val) {
          this.set('mail', val);
        },
      },
    });
    Item.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      values.virtualMail = 'not an email';
    });

    await expect(Item.upsert({ name: 'Whiskers' }, { fields: ['name'] })).to.be.rejected;

    expect(stub).not.to.have.been.called;
  });

  it('updates attributes set by beforeValidate after beforeUpsert changed values', async () => {
    const Item = sequelize.define('Item', { name: DataTypes.STRING, slug: DataTypes.STRING });
    stub.resolves([Item.build(), true]);
    Item.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      values.name = 'Hooked';
    });
    Item.hooks.addListener('beforeValidate', instance => {
      if (instance.get('name') === 'Hooked') {
        instance.set('slug', 'hooked');
      }
    });

    await Item.upsert({ name: 'Whiskers' });

    const [, insertValues, updateValues] = stub.getCall(0).args;
    expect(insertValues.slug).to.equal('hooked');
    expect(updateValues.slug).to.equal('hooked');
  });

  it('validates once when beforeUpsert changes nothing', async () => {
    const validate = sinon.spy(vars.User.prototype, 'validate');
    const unhook = vars.User.hooks.addListener('beforeUpsert', () => {});

    try {
      await vars.User.upsert({ name: 'Old Cat', secretValue: 1 });
    } finally {
      unhook();
      validate.restore();
    }

    expect(validate).to.have.been.calledOnce;
  });

  it('keeps the changes beforeUpsert makes to options.fields', async () => {
    const unhook = vars.User.hooks.addListener('beforeUpsert', (attributes, options) => {
      const values = attributes as unknown as Record<string, unknown>;
      values.name = 'Hooked Cat';
      values.virtualValue = '222';
      options.fields = ['name'];
    });

    try {
      await vars.User.upsert({ name: 'Old Cat', secretValue: 1 });
    } finally {
      unhook();
    }

    const [, insertValues, updateValues] = stub.getCall(0).args;
    expect(insertValues.name).to.equal('Hooked Cat');
    expect(insertValues.value).to.equal('222');
    expect(updateValues.name).to.equal('Hooked Cat');
    expect(updateValues).not.to.have.property('value');
    expect(updateValues).not.to.have.property('secretValue');
  });

  it('removes properties deleted in beforeUpsert from insert and update values', async () => {
    const unhook = vars.User.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      delete values.name;
    });

    try {
      await vars.User.upsert({ name: 'Old Cat', secretValue: 1 });
    } finally {
      unhook();
    }

    const [, insertValues, updateValues] = stub.getCall(0).args;
    expect(insertValues).not.to.have.property('name');
    expect(updateValues).not.to.have.property('name');
  });

  it('updates the creation timestamp if beforeUpsert lists it in options.fields', async () => {
    const createdAt = new Date('2020-01-01T00:00:00.000Z');
    const unhook = vars.UserUnderscored.hooks.addListener('beforeUpsert', (_values, options) => {
      options.fields = ['name', 'createdAt'];
    });

    try {
      await vars.UserUnderscored.upsert({ name: 'Old Cat', createdAt });
    } finally {
      unhook();
    }

    expect(stub.getCall(0).args[2].created_at).to.equal(createdAt);
  });

  it('validates a value set by beforeUpsert that equals the default value', async () => {
    const Cat = sequelize.define('Cat', {
      name: DataTypes.STRING,
      mood: { type: DataTypes.STRING, defaultValue: '', validate: { notEmpty: true } },
    });
    Cat.hooks.addListener('beforeUpsert', attributes => {
      const values = attributes as unknown as Record<string, unknown>;
      values.mood = '';
    });

    await expect(Cat.upsert({ name: 'Whiskers' })).to.be.rejectedWith('notEmpty');

    expect(stub).not.to.have.been.called;
  });

  it('updates all changed fields if beforeUpsert removes options.fields', async () => {
    const unhook = vars.UserUnderscored.hooks.addListener('beforeUpsert', (_values, options) => {
      delete options.fields;
    });

    try {
      await vars.UserUnderscored.upsert({ name: 'Old Cat' });
    } finally {
      unhook();
    }

    expect(Object.keys(stub.getCall(0).args[2])).to.deep.equal(['name', 'updated_at']);
  });
});
