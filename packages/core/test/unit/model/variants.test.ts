import type { ModelStatic } from '@sequelize/core';
import { DataTypes, Op, literal } from '@sequelize/core';
import { expect } from 'chai';
import assert from 'node:assert';
import { setImmediate } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import sinon from 'sinon';
import { beforeEach2, expectsql, sequelize } from '../../support.js';

describe('Model.getInitialModel', () => {
  it('always returns the initial model', () => {
    const User = sequelize.define(
      'User',
      {},
      {
        scopes: {
          scope1: {
            where: literal(''),
          },
        },
      },
    );

    expect(User.withSchema('abc').getInitialModel()).to.eq(User);
    expect(User.withSchema('abc').withScope('scope1').getInitialModel()).to.eq(User);
    expect(User.withScope('scope1').getInitialModel()).to.eq(User);
  });
});

describe('Model variant hooks', () => {
  const vars = beforeEach2(() => {
    const defineTimeHook = sinon.spy();

    const User = sequelize.define(
      'User',
      { name: DataTypes.STRING },
      {
        scopes: {
          scope1: {
            where: { name: 'abc' },
          },
        },
        hooks: {
          beforeFind: defineTimeHook,
        },
      },
    );

    return { User, defineTimeHook };
  });

  let selectStub: sinon.SinonStub;
  beforeEach(() => {
    selectStub = sinon.stub(sequelize.queryInterface, 'select').resolves([]);
  });

  afterEach(() => {
    selectStub.restore();
  });

  function getVariants() {
    const { User } = vars;

    return {
      withScope: User.withScope('scope1'),
      withoutScope: User.withoutScope(),
      withSchema: User.withSchema('abc'),
      'withSchema + withScope': User.withSchema('abc').withScope('scope1'),
    };
  }

  it('runs listeners added to the initial model before the variant was created', async () => {
    const { User } = vars;

    const listener = sinon.spy();
    User.hooks.addListener('beforeFind', listener);

    for (const [name, variant] of Object.entries(getVariants())) {
      listener.resetHistory();
      // eslint-disable-next-line no-await-in-loop
      await variant.findAll();
      expect(listener.callCount).to.eq(1, name);
    }
  });

  it('runs listeners added to the initial model after the variant was created', async () => {
    const { User } = vars;

    const variants = getVariants();

    const listener = sinon.spy();
    User.beforeFind(listener);

    for (const [name, variant] of Object.entries(variants)) {
      listener.resetHistory();
      // eslint-disable-next-line no-await-in-loop
      await variant.findAll();
      expect(listener.callCount).to.eq(1, name);
    }
  });

  it('runs hooks defined in the model options once', async () => {
    const { defineTimeHook } = vars;

    for (const [name, variant] of Object.entries(getVariants())) {
      defineTimeHook.resetHistory();
      // eslint-disable-next-line no-await-in-loop
      await variant.findAll();
      expect(defineTimeHook.callCount).to.eq(1, name);
    }
  });

  it('shares listeners added or removed through a variant with the initial model', async () => {
    const { User } = vars;

    const variant = User.withScope('scope1');
    const listener = sinon.spy();
    variant.addHook('beforeFind', 'myListener', listener);

    await User.findAll();
    expect(listener.callCount).to.eq(1);

    User.withoutScope().removeHook('beforeFind', 'myListener');

    await User.findAll();
    await variant.findAll();
    expect(listener.callCount).to.eq(1);
  });

  it('does not run the beforeDefine and afterDefine hooks for variants', async () => {
    const beforeDefine = sinon.spy();
    const pluginListener = sinon.spy();
    const removeBeforeDefine = sequelize.hooks.addListener('beforeDefine', beforeDefine);
    const removeAfterDefine = sequelize.hooks.addListener('afterDefine', model => {
      model.hooks.addListener('beforeFind', pluginListener, 'plugin');
    });

    try {
      const Project = sequelize.define('Project', {}, { scopes: { scope1: {} } });
      const variants = [
        Project.withScope('scope1'),
        Project.withoutScope(),
        Project.withSchema('abc'),
      ];

      expect(beforeDefine.callCount).to.eq(1);

      await variants[0].findAll();
      expect(pluginListener.callCount).to.eq(1);
    } finally {
      removeBeforeDefine();
      removeAfterDefine();
    }
  });

  it('updates the attribute getters & setters of variants when their definition is refreshed', () => {
    const { User } = vars;

    const Project = sequelize.define('Project', {});
    const ScopedUser = User.withScope('scope1');
    Project.hasMany(ScopedUser, { as: 'scopedUsers' });

    expect(ScopedUser.modelDefinition.attributes.has('projectId')).to.eq(true);

    const user = ScopedUser.build({ projectId: 1 });
    // @ts-expect-error -- projectId is not declared on the model type
    expect(user.projectId).to.eq(1);
  });
});

describe('Model variant reuse', () => {
  const vars = beforeEach2(() => {
    const Project = sequelize.define('Project', {}, { scopes: { scope1: {} } });
    const User = sequelize.define(
      'User',
      { name: DataTypes.STRING, birthday: DataTypes.DATE },
      {
        scopes: {
          where: (where: any) => ({ where }),
          whereAlias: (where: any) => ({ where }),
        },
      },
    );
    User.hasMany(Project, { as: 'projects' });

    return { User, Project };
  });

  // each factory creates new values, to ensure that they are compared by value and not by reference
  const scopeFactories: Record<string, () => unknown> = {
    number: () => ({ name: 1 }),
    'other number': () => ({ name: 2 }),
    string: () => ({ name: '1' }),
    bigint: () => ({ name: 1n }),
    null: () => ({ name: null }),
    'other attribute': () => ({ birthday: null }),
    array: () => ({ name: ['a', 'b'] }),
    'array in another order': () => ({ name: ['b', 'a'] }),
    'array with another separator': () => ({ name: ['a,b'] }),
    'array with a comma': () => ({ name: ['a', 'string b'] }),
    'array with text that looks like a value': () => ({ name: ['a,string b'] }),
    'long array': () => ({ name: Array.from({ length: 200 }, (_, i) => i) }),
    'other long array': () => ({ name: Array.from({ length: 200 }, (_, i) => i % 199) }),
    operator: () => ({ name: { [Op.gt]: 'a' } }),
    'other operator': () => ({ name: { [Op.lt]: 'a' } }),
    'nested operators': () => ({ [Op.or]: [{ name: 'a' }, { name: { [Op.in]: ['b'] } }] }),
    date: () => ({ birthday: new Date(0) }),
    'other date': () => ({ birthday: new Date(1) }),
    buffer: () => ({ name: Buffer.from('a') }),
    'other buffer': () => ({ name: Buffer.from('b') }),
    'long buffer': () => ({ name: Buffer.alloc(200, 'a') }),
    'other long buffer': () => ({
      name: Buffer.concat([Buffer.alloc(199, 'a'), Buffer.from('b')]),
    }),
    literal: () => literal('a'),
    'other literal': () => literal('b'),
    'deeply nested': () => ({ name: [[[[[[[[[[[[[['a']]]]]]]]]]]]]] }),
    'other deeply nested': () => ({ name: [[[[[[[[[[[[[['b']]]]]]]]]]]]]] }),
  };

  it('returns the same variant for equal scopes, and different variants for different scopes', () => {
    const { User } = vars;

    const variants = new Map<string, ModelStatic>();
    for (const [name, createWhere] of Object.entries(scopeFactories)) {
      for (const scopeName of ['where', 'whereAlias']) {
        for (const schema of ['abc', 'def']) {
          variants.set(
            `${name} ${scopeName} ${schema}`,
            User.withSchema(schema).withScope({ method: [scopeName, createWhere()] }),
          );
        }
      }
    }

    expect(new Set(variants.values()).size).to.eq(variants.size);

    for (const [name, createWhere] of Object.entries(scopeFactories)) {
      for (const scopeName of ['where', 'whereAlias']) {
        for (const schema of ['abc', 'def']) {
          expect(User.withSchema(schema).withScope({ method: [scopeName, createWhere()] })).to.eq(
            variants.get(`${name} ${scopeName} ${schema}`),
          );
        }
      }
    }
  });

  it('ignores the order of the keys of a scope', () => {
    const { User } = vars;

    const variant = User.withScope({
      where: { name: { [Op.gt]: 'a', [Op.lt]: 'b' }, birthday: null },
    });

    expect(
      User.withScope({ where: { birthday: null, name: { [Op.lt]: 'b', [Op.gt]: 'a' } } }),
    ).to.eq(variant);
  });

  it('supports scopes that use the same object many times', () => {
    const { User } = vars;

    // counts how many times the innermost value is read, which is 6 ** 6 times if every use of every object is described
    let readCount = 0;
    const createWhere = (keys: string[], innermost: string) => {
      let value: object = literal(innermost);
      Object.defineProperty(value, 'val', {
        enumerable: true,
        get() {
          readCount++;

          return [innermost];
        },
      });

      for (let depth = 0; depth < 6; depth++) {
        const child = value;
        value = Object.fromEntries(keys.map(key => [key, child]));
      }

      return { name: value };
    };

    const keys = ['a', 'b', 'c', 'd', 'e', 'f'];
    const variant = User.withScope({ method: ['where', createWhere(keys, 'x')] });
    expect(readCount).to.be.within(1, 10_000);

    expect(User.withScope({ method: ['where', createWhere([...keys].reverse(), 'x')] })).to.eq(
      variant,
    );
    expect(User.withScope({ method: ['where', createWhere(keys, 'y')] })).not.to.eq(variant);
  });

  it('compares the models included by a scope', () => {
    const { User, Project } = vars;

    const createVariant = (model: ModelStatic) =>
      User.withScope({ include: [{ model, association: 'projects' }] });

    const variant = createVariant(Project);

    expect(createVariant(Project)).to.eq(variant);
    expect(createVariant(Project.withScope('scope1'))).not.to.eq(variant);
  });

  it('returns the initial model for its current default scope', () => {
    const { User } = vars;

    expect(User.withoutScope().withScope('defaultScope')).to.eq(User);

    User.addScope('defaultScope', { where: { name: 'a' } }, { override: true });

    expect(User.withoutScope()).not.to.eq(User);
    expect(User.withoutScope().withScope('defaultScope')).to.eq(User);
  });

  it('does not compare a scope with the scope of every other variant', () => {
    const { User } = vars;

    // counts how many times the parameter of the first variant is read
    let readCount = 0;
    const parameter = literal('first');
    Object.defineProperty(parameter, 'val', {
      enumerable: true,
      get() {
        readCount++;

        return ['first'];
      },
    });

    const variants = [User.withScope({ method: ['where', parameter] })];
    readCount = 0;

    for (let i = 0; i < 50; i++) {
      variants.push(User.withScope({ method: ['where', literal(`parameter ${i}`)] }));
    }

    expect(new Set(variants).size).to.eq(51);
    expect(readCount).to.eq(0);
  });

  it('does not keep variants that are no longer used in memory', async () => {
    const { User } = vars;

    setFlagsFromString('--expose-gc');
    const collectGarbage = runInNewContext('gc') as () => void;

    const refs = Array.from(
      { length: 10 },
      (_, i) => new WeakRef(User.withScope({ where: { name: i } })),
    );

    // the target of a new WeakRef cannot be collected before the current task ends
    await setImmediate();
    collectGarbage();

    // the most recently created variant can stay in memory for longer
    expect(refs.slice(0, -1).filter(ref => ref.deref())).to.have.length(0);
  });
});

// Regression tests for https://github.com/sequelize/sequelize/issues/15860
describe('Model variants of a model with ARRAY attributes', () => {
  if (!sequelize.dialect.supports.dataTypes.ARRAY) {
    return;
  }

  const vars = beforeEach2(() => {
    const User = sequelize.define(
      'User',
      {
        integers: DataTypes.ARRAY(DataTypes.INTEGER),
        strings: DataTypes.ARRAY(DataTypes.STRING(20)),
        nested: DataTypes.ARRAY(DataTypes.ARRAY(DataTypes.INTEGER)),
        enums: DataTypes.ARRAY(DataTypes.ENUM('a', 'b')),
      },
      {
        scopes: {
          scope1: {
            where: { integers: [1] },
          },
        },
      },
    );

    return { User };
  });

  const arrayAttributeNames = ['integers', 'strings', 'nested', 'enums'];

  function getArrayType(model: ModelStatic, attributeName: string) {
    const type = model.modelDefinition.attributes.getOrThrow(attributeName).type;
    assert(type instanceof DataTypes.ARRAY);

    return type;
  }

  /**
   * Returns the model that the ARRAY type of an attribute, and each DataType nested in it, are attached to.
   *
   * @param model
   * @param attributeName
   */
  function getAttachedModels(model: ModelStatic, attributeName: string) {
    const attachedModels = [];

    let type: unknown = getArrayType(model, attributeName);
    while (type instanceof DataTypes.ABSTRACT) {
      assert(type.usageContext && 'model' in type.usageContext);
      attachedModels.push(type.usageContext.model);

      type = type instanceof DataTypes.ARRAY ? type.options.type : null;
    }

    return attachedModels;
  }

  const variantFactories: Record<string, (model: ModelStatic) => ModelStatic> = {
    withScope: model => model.withScope('scope1'),
    withoutScope: model => model.withoutScope(),
    withSchema: model => model.withSchema('abc'),
    'withSchema + withScope': model => model.withSchema('abc').withScope('scope1'),
  };

  for (const [name, createVariant] of Object.entries(variantFactories)) {
    it(`attaches the ARRAY types of a ${name} variant to that variant`, () => {
      const { User } = vars;

      const Variant = createVariant(User);
      expect(Variant).not.to.eq(User);

      for (const attributeName of arrayAttributeNames) {
        for (const attachedModel of getAttachedModels(Variant, attributeName)) {
          expect(attachedModel).to.eq(Variant, attributeName);
        }

        // the initial model keeps its own types
        for (const attachedModel of getAttachedModels(User, attributeName)) {
          expect(attachedModel).to.eq(User, attributeName);
        }
      }
    });
  }

  it('names the enum of an ARRAY(ENUM) attribute after the table of the variant', () => {
    const { User } = vars;

    const Variant = User.withSchema('abc');

    expectsql(getArrayType(Variant, 'enums').toSql(), {
      postgres: '"abc"."enum_Users_enums"[]',
    });
    expectsql(getArrayType(User, 'enums').toSql(), {
      postgres: '"public"."enum_Users_enums"[]',
    });
  });
});
