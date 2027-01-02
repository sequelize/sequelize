import type { FindOptions, Includeable, Model, ModelStatic } from '@sequelize/core';
import { DataTypes, col, fn } from '@sequelize/core';
import { expect } from 'chai';
import { beforeEach2, sequelize } from '../support.js';

type QueryOptions = Pick<FindOptions, 'minifyAliases' | 'subQuery'>;

async function findUserIds(
  User: ModelStatic<Model>,
  include: Includeable[],
  options: QueryOptions = {},
): Promise<unknown[]> {
  const users = await User.findAll({
    attributes: ['id'],
    include,
    limit: 10,
    order: [['id', 'ASC']],
    ...options,
  });

  return users.map(user => user.get('id'));
}

describe('Include', () => {
  const vars = beforeEach2(async () => {
    const User = sequelize.define(
      'User',
      {
        uuid: {
          type: DataTypes.STRING,
          unique: true,
          columnName: 'user_uuid',
        },
      },
      { timestamps: false },
    );
    const Tag = sequelize.define('Tag', {}, { timestamps: false });
    const parent = User.belongsTo(User, {
      as: 'parent',
      foreignKey: 'parentId',
    });
    const manager = User.belongsTo(User, {
      as: 'manager',
      foreignKey: 'managerId',
    });
    const tags = User.belongsToMany(Tag, {
      through: 'UserTags',
      sourceKey: 'uuid',
    });

    await sequelize.sync({ force: true });

    const user = await User.create({ uuid: 'user-1' });
    const child = await User.create({ uuid: 'user-2' });
    const employee = await User.create({ uuid: 'user-3' });
    const tag = await Tag.create();
    await parent.set(child, user);
    await manager.set(employee, child);
    await tags.add(user, tag);

    const include: Includeable[] = [
      {
        association: tags,
        attributes: [],
        through: { attributes: [] },
        required: true,
      },
    ];

    const nestedInclude = {
      association: parent,
      attributes: [],
      required: true,
      include,
    };

    const deeplyNestedInclude = {
      association: manager,
      attributes: [],
      required: true,
      include: [nestedInclude],
    };

    return {
      User,
      include,
      optionalInclude: { association: tags, through: { attributes: [] } },
      nestedInclude,
      deeplyNestedInclude,
      expectedIds: [user.get('id')],
      expectedNestedIds: [child.get('id')],
      expectedDeeplyNestedIds: [employee.get('id')],
      allIds: [user.get('id'), child.get('id'), employee.get('id')],
    };
  });

  it('uses the sourceKey with subQuery false', async () => {
    const ids = await findUserIds(vars.User, vars.include, { subQuery: false });

    expect(ids).to.deep.equal(vars.expectedIds);
  });

  it('keeps the sourceKey available with subQuery true', async () => {
    const ids = await findUserIds(vars.User, vars.include, { subQuery: true });

    expect(ids).to.deep.equal(vars.expectedIds);
  });

  it('keeps the sourceKey available when the subquery is selected automatically', async () => {
    const ids = await findUserIds(vars.User, vars.include);

    expect(ids).to.deep.equal(vars.expectedIds);
  });

  it('keeps the sourceKey available when aliases are minified', async () => {
    const ids = await findUserIds(vars.User, vars.include, {
      subQuery: true,
      minifyAliases: true,
    });

    expect(ids).to.deep.equal(vars.expectedIds);
  });

  it('uses the sourceKey column for a nested self-association', async () => {
    const ids = await findUserIds(vars.User, [{ ...vars.nestedInclude, subQuery: false }], {
      subQuery: true,
    });

    expect(ids).to.deep.equal(vars.expectedNestedIds);
  });

  it('keeps the sourceKey of a nested include available when that include is in the subquery', async () => {
    const ids = await findUserIds(vars.User, [vars.nestedInclude], { subQuery: true });

    expect(ids).to.deep.equal(vars.expectedNestedIds);
  });

  it('keeps the sourceKey of a nested include available when aliases are minified', async () => {
    const ids = await findUserIds(vars.User, [vars.nestedInclude], {
      subQuery: true,
      minifyAliases: true,
    });

    expect(ids).to.deep.equal(vars.expectedNestedIds);
  });

  it('keeps the sourceKey of a deeply nested include available', async () => {
    const ids = await findUserIds(vars.User, [vars.deeplyNestedInclude], { subQuery: true });

    expect(ids).to.deep.equal(vars.expectedDeeplyNestedIds);
  });

  it('keeps the sourceKey available for an optional include', async () => {
    const ids = await findUserIds(vars.User, [vars.optionalInclude]);

    expect(ids).to.deep.equal(vars.allIds);
  });

  for (const minifyAliases of [false, true]) {
    it(`joins on the sourceKey when other values use its name and alias, with minifyAliases ${minifyAliases}`, async () => {
      const users = await vars.User.findAll({
        attributes: ['id', [fn('UPPER', col('User.user_uuid')), 'uuid'], ['id', 'sourceKey_uuid']],
        include: vars.include,
        limit: 10,
        minifyAliases,
      });

      expect(users.map(user => user.get('uuid'))).to.deep.equal(['USER-1']);

      const ids = await findUserIds(
        vars.User,
        [
          {
            ...vars.nestedInclude,
            attributes: [
              ['id', 'uuid'],
              ['id', 'sourceKey_uuid'],
            ],
          },
        ],
        { subQuery: true, minifyAliases },
      );

      expect(ids).to.deep.equal(vars.expectedNestedIds);
    });
  }
});
