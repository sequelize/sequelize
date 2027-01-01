import type { ModelStatic } from '@sequelize/core';
import { DataTypes, literal } from '@sequelize/core';
import { expect } from 'chai';
import assert from 'node:assert';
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
