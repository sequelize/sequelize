import type { FindOptions, ModelStatic } from '@sequelize/core';
import { DataTypes, Op, col, fn, sql } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from './support.js';

const supportsJson = sequelize.dialect.supports.dataTypes.JSON;
const maxAliasLength = Math.min(sequelize.dialect.supports.maxTableAliasLength, 256);

const columnOverLimit = 'a'.repeat(maxAliasLength - 5);
const sameColumnPrefix = 'b'.repeat(maxAliasLength - 2);
const parentOfNested = 'c'.repeat(maxAliasLength - 20);
const nested = 'd'.repeat(30);
const tableOverLimit = 'e'.repeat(maxAliasLength + 1);

describe('minifyAliases', () => {
  setResetMode('none');

  const vars = beforeAll2(async () => {
    const primaryKey = (columnName: string) => ({
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      columnName,
    });

    const User = sequelize.define(
      'User',
      {
        id: primaryKey('user_id'),
        name: { type: DataTypes.STRING, columnName: 'user_name' },
        age: DataTypes.INTEGER,
        active: { type: DataTypes.BOOLEAN, columnName: 'is_active' },
        ...(supportsJson && { settings: { type: DataTypes.JSON, columnName: 'user_settings' } }),
      },
      { timestamps: false },
    );
    const Task = sequelize.define(
      'Task',
      {
        id: primaryKey('task_id'),
        title: { type: DataTypes.STRING, columnName: 'task_title' },
        prio: DataTypes.INTEGER,
        userId: { type: DataTypes.INTEGER, columnName: 'user_fk' },
      },
      { timestamps: false },
    );
    const Tag = sequelize.define(
      'Tag',
      {
        label: DataTypes.STRING,
        tone: DataTypes.STRING,
        ttwo: DataTypes.STRING,
      },
      { timestamps: false },
    );

    User.hasMany(Task, { as: 'tasks', foreignKey: 'userId', inverse: 'user' });
    Task.belongsToMany(Tag, {
      as: 'tags',
      through: 'TaskTag',
      foreignKey: 'taskId',
      otherKey: 'tagId',
      inverse: 'taggedTasks',
    });

    for (const as of [columnOverLimit, sameColumnPrefix, parentOfNested, tableOverLimit]) {
      Task.belongsTo(Tag, { as, foreignKey: { name: 'mainTagId', columnName: 'main_tag' } });
    }

    Tag.hasMany(Tag, {
      as: 'children',
      foreignKey: { name: 'parentId', columnName: 'parent' },
      inverse: { as: nested },
    });

    await sequelize.sync({ force: true });

    await User.bulkCreate([
      { id: 1, name: 'anna', age: 30, active: true, settings: { theme: 'dark' } },
      { id: 2, name: 'bob', age: 30, active: true, settings: { theme: 'light' } },
      { id: 3, name: 'cleo', age: 41, active: false, settings: { theme: 'dark' } },
    ]);
    await Tag.bulkCreate([{ id: 1, label: 'parent', tone: 'one', ttwo: 'two' }]);
    await Tag.bulkCreate([{ id: 2, label: 'child', tone: 'one', ttwo: 'two', parentId: 1 }]);
    await Task.bulkCreate(
      [1, 2, 3, 4, 5, 6].map(id => ({
        id,
        title: `task-${id}`,
        prio: 1 + (id % 3),
        userId: Math.ceil(id / 2),
        mainTagId: 2,
      })),
    );
    await sequelize.models.getOrThrow('TaskTag').bulkCreate([
      { taskId: 1, tagId: 1 },
      { taskId: 1, tagId: 2 },
      { taskId: 3, tagId: 2 },
      { taskId: 6, tagId: 1 },
    ]);

    return { User, Task, Tag };
  });

  const queries: Record<string, () => [ModelStatic, FindOptions]> = {
    'renamed columns that need parsing': () => [vars.User, { order: ['id'] }],
    'a hasMany include with a limit': () => [
      vars.User,
      {
        include: ['tasks'],
        limit: 2,
        order: [
          ['name', 'DESC'],
          ['tasks', 'title', 'ASC'],
        ],
      },
    ],
    'a belongsTo and a belongsToMany include with a limit': () => [
      vars.Task,
      { include: ['user', 'tags'], limit: 3, order: ['title', ['tags', 'id', 'ASC']] },
    ],
    'a required include with nested includes and a limit': () => [
      vars.Task,
      {
        include: [{ association: 'user', required: true, include: ['tasks'] }, 'tags'],
        limit: 1,
        order: ['title', ['tags', 'id', 'ASC'], ['user', 'tasks', 'id', 'ASC']],
      },
    ],
    'a where on a nested include with a limit': () => [
      vars.User,
      {
        include: [
          {
            association: 'tasks',
            required: true,
            include: [{ association: 'tags', where: { label: { [Op.like]: 'chi%' } } }],
          },
        ],
        limit: 2,
        order: ['name'],
      },
    ],
    'a where on a column of a nested include': () => [
      vars.User,
      {
        include: [{ association: 'tasks', include: ['tags'] }],
        where: { '$tasks.tags.label$': 'child' },
        order: ['id'],
      },
    ],
    'a separate include with a limit': () => [
      vars.Tag,
      {
        include: [
          {
            association: 'children',
            separate: true,
            limit: 1,
            order: [['label', 'DESC']],
            include: [nested],
          },
        ],
        order: ['id'],
      },
    ],
    'an include with a literal that names itself': () => [
      vars.Task,
      {
        include: [
          'tags',
          {
            association: 'user',
            attributes: ['id', sql`${col('user.age')} AS ${sql.identifier('user.years')}`],
          },
        ],
        order: ['id', ['tags', 'id', 'ASC']],
      },
    ],
    'a nested include with a literal that names itself and a limit': () => [
      vars.User,
      {
        include: [
          {
            association: 'tasks',
            include: [
              'tags',
              {
                association: 'user',
                attributes: [
                  sql`${col('tasks->user.age')} AS ${sql.identifier('tasks.user.years')}`,
                  'id',
                ],
              },
            ],
          },
        ],
        limit: 2,
        order: ['name', ['tasks', 'id', 'ASC'], ['tasks', 'tags', 'id', 'ASC']],
      },
    ],
    'ordering by nested includes': () => [
      vars.User,
      {
        include: [{ association: 'tasks', include: ['tags'] }],
        order: ['id', ['tasks', 'title', 'DESC'], ['tasks', 'tags', 'label', 'DESC']],
      },
    ],
    'a limit without a subquery': () => [
      vars.User,
      { include: ['tasks'], order: ['id', ['tasks', 'id', 'ASC']], limit: 3, subQuery: false },
    ],
    'grouping over an include': () => [
      vars.Task,
      {
        attributes: [[fn('COUNT', col('Task.task_id')), 'count']],
        include: [{ association: 'user', attributes: ['name'] }],
        group: ['user.user_name'],
        order: [['user', 'name', 'ASC']],
        raw: true,
      },
    ],
    'raw without nest': () => [
      vars.User,
      { include: ['tasks'], raw: true, order: ['id', ['tasks', 'id', 'ASC']] },
    ],
    'raw and nest': () => [
      vars.User,
      { include: ['tasks'], raw: true, nest: true, order: ['id', ['tasks', 'id', 'ASC']] },
    ],
    'ordering by a computed attribute with a limit': () => [
      vars.User,
      {
        attributes: ['id', [fn('UPPER', col('user_name')), 'upperName']],
        order: [['upperName', 'DESC']],
        limit: 2,
        raw: true,
      },
    ],
    'grouping by an attribute that is aliased to its own name': () => [
      vars.User,
      {
        attributes: [
          ['age', 'age'],
          [fn('COUNT', col('user_id')), 'count'],
        ],
        group: ['age'],
        order: [['age', 'ASC']],
        raw: true,
      },
    ],
    'grouping by a column when an alias has the same name': () => [
      vars.Task,
      {
        attributes: [
          [fn('SIGN', col('prio')), 'prio'],
          [fn('COUNT', col('task_id')), 'count'],
        ],
        group: ['prio'],
        raw: true,
      },
    ],
    'grouping by a column of an include when an alias has the same name': () => [
      vars.Task,
      {
        attributes: [
          [fn('MAX', col('prio')), 'age'],
          [fn('COUNT', col('task_id')), 'count'],
        ],
        include: [{ association: 'user', attributes: [] }],
        group: ['age'],
        order: [[fn('COUNT', col('task_id')), 'ASC']],
        raw: true,
      },
    ],
  };

  for (const [name, getQuery] of Object.entries(queries)) {
    it(`does not change the result of ${name}`, async () => {
      const [model, options] = getQuery();
      const expected = await model.findAll({ ...options, minifyAliases: false });
      const actual = await model.findAll({ ...options, minifyAliases: true });

      expect(expected).to.not.be.empty;
      expect(JSON.parse(JSON.stringify(actual))).to.deep.equal(
        JSON.parse(JSON.stringify(expected)),
      );
    });
  }

  it('supports column aliases that exceed the maximum length', async () => {
    const task: any = await vars.Task.findOne({
      include: [columnOverLimit],
      minifyAliases: true,
      rejectOnEmpty: true,
    });

    expect(task[columnOverLimit].label).to.equal('child');
  });

  it('supports column aliases that only differ after the maximum length', async () => {
    const task: any = await vars.Task.findOne({
      include: [sameColumnPrefix],
      minifyAliases: true,
      rejectOnEmpty: true,
    });

    expect(task[sameColumnPrefix].tone).to.equal('one');
    expect(task[sameColumnPrefix].ttwo).to.equal('two');
  });

  it('supports nested table aliases that exceed the maximum length', async () => {
    const task: any = await vars.Task.findOne({
      include: [{ association: parentOfNested, include: [nested] }],
      minifyAliases: true,
      rejectOnEmpty: true,
    });

    expect(task[parentOfNested][nested].label).to.equal('parent');
  });

  it('supports a table alias that exceeds the maximum length', async () => {
    const task: any = await vars.Task.findOne({
      include: [{ association: tableOverLimit, where: { label: 'child' } }],
      order: [[tableOverLimit, 'label', 'ASC']],
      minifyAliases: true,
      rejectOnEmpty: true,
    });

    expect(task[tableOverLimit].label).to.equal('child');
  });
});
