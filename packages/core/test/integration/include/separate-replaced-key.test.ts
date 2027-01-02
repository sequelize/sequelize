import type { FindAttributeOptions, FindOptions, Model } from '@sequelize/core';
import { DataTypes, col, fn } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize } from '../../support.js';
import { setResetMode } from '../support.js';

describe('separate includes whose key is replaced by another selected value', () => {
  setResetMode('none');

  // A user has the same name as code
  const users = [
    { name: 'a', otherCode: 'b', otherTaskCode: 'c' },
    { name: 'b', otherCode: 'c', otherTaskCode: 'a' },
    { name: 'c', otherCode: 'a', otherTaskCode: 'b' },
  ];
  const userAttributes: FindAttributeOptions = ['name', ['otherCode', 'code']];
  const taskAttributes: FindAttributeOptions = ['title', ['otherCode', 'userCode']];

  const vars = beforeAll2(async () => {
    const options = { timestamps: false };
    const Team = sequelize.define('Team', { name: DataTypes.STRING }, options);
    const User = sequelize.define(
      'User',
      {
        name: DataTypes.STRING,
        code: {
          type: DataTypes.STRING(10),
          allowNull: false,
          unique: true,
          columnName: 'user_code',
        },
        otherCode: DataTypes.STRING(10),
      },
      options,
    );
    const Task = sequelize.define(
      'Task',
      {
        title: DataTypes.STRING,
        userCode: { type: DataTypes.STRING(10), columnName: 'owner_code' },
        otherCode: DataTypes.STRING(10),
      },
      { ...options, scopes: { replaced: { attributes: taskAttributes } } },
    );
    const Note = sequelize.define(
      'Note',
      {
        title: DataTypes.STRING,
        userCode: DataTypes.STRING(10),
        otherCode: DataTypes.STRING(10),
      },
      { ...options, defaultScope: { attributes: taskAttributes } },
    );
    const Switch = sequelize.define(
      'Switch',
      {
        isOn: { type: DataTypes.BOOLEAN, allowNull: false, unique: true },
        isLocked: DataTypes.BOOLEAN,
      },
      options,
    );
    const Lamp = sequelize.define(
      'Lamp',
      { title: DataTypes.STRING, isOn: DataTypes.BOOLEAN, isBroken: DataTypes.BOOLEAN },
      options,
    );

    const teamUsers = Team.hasMany(User, { as: 'users', foreignKey: 'teamId' });
    const key = { sourceKey: 'code', foreignKey: 'userCode' } as const;
    const tasks = User.hasMany(Task, { as: 'tasks', ...key });
    const notes = User.hasMany(Note, { as: 'notes', ...key });
    const lamps = Switch.hasMany(Lamp, { as: 'lamps', sourceKey: 'isOn', foreignKey: 'isOn' });

    await sequelize.sync({ force: true });

    const team = await Team.create({ name: 'team' });
    await User.bulkCreate(
      users.map(({ name, otherCode }) => ({
        name,
        code: name,
        otherCode,
        teamId: team.get('id'),
      })),
    );
    const children = users.flatMap(({ name, otherTaskCode }) =>
      [`${name}1`, `${name}2`].map(title => ({ title, userCode: name, otherCode: otherTaskCode })),
    );
    await Task.bulkCreate(children);
    await Note.bulkCreate(children);

    await Switch.create({ isOn: true, isLocked: false });
    await Switch.create({ isOn: false, isLocked: true });
    await Lamp.create({ title: 'on', isOn: true, isBroken: false });
    await Lamp.create({ title: 'off', isOn: false, isBroken: true });

    return { Team, User, Task, Switch, teamUsers, tasks, notes, lamps };
  });

  function toPlain(instances: Model[]) {
    return instances.map(instance => instance.get({ plain: true }));
  }

  function toPlainEntries(result: Map<any, Model[]>) {
    return [...result].map(([key, instances]) => [key, toPlain(instances)]);
  }

  for (const minifyAliases of [false, true]) {
    describe(`with minifyAliases ${minifyAliases}`, () => {
      const findOptions: FindOptions = { order: ['name'], minifyAliases };

      for (const limit of [undefined, 1]) {
        describe(limit ? 'with a limit' : 'without limit', () => {
          const separate = { separate: true, order: ['title'], ...(limit && { limit }) };
          const getTitles = (name: string) => [`${name}1`, `${name}2`].slice(0, limit);
          const getTasks = (name: string, userCode: string) =>
            getTitles(name).map(title => ({ title, userCode }));

          it('uses the source key of the parent', async () => {
            const results = await vars.User.findAll({
              ...findOptions,
              attributes: userAttributes,
              include: [{ association: vars.tasks, attributes: ['title'], ...separate }],
            });

            expect(toPlain(results)).to.deep.equal(
              users.map(({ name, otherCode }) => ({
                name,
                code: otherCode,
                tasks: getTitles(name).map(title => ({ title })),
              })),
            );
          });

          it('uses the foreign key of the included rows', async () => {
            const options = {
              ...findOptions,
              attributes: ['name'],
              include: [{ association: vars.tasks, attributes: taskAttributes, ...separate }],
            };
            const expected = users.map(({ name, otherTaskCode }) => ({
              name,
              code: name,
              tasks: getTasks(name, otherTaskCode),
            }));

            expect(toPlain(await vars.User.findAll(options))).to.deep.equal(expected);

            const user = await vars.User.findOne({ ...options, rejectOnEmpty: true });
            expect(user.get({ plain: true })).to.deep.equal(expected[0]);
          });

          it('uses the foreign key if a scope replaces it', async () => {
            const results = await vars.User.findAll({
              ...findOptions,
              attributes: ['name'],
              include: [
                { model: vars.Task.withScope('replaced'), as: 'tasks', ...separate },
                { association: vars.notes, ...separate },
              ],
            });

            expect(toPlain(results)).to.deep.equal(
              users.map(({ name, otherTaskCode }) => ({
                name,
                code: name,
                tasks: getTasks(name, otherTaskCode),
                notes: getTasks(name, otherTaskCode),
              })),
            );
          });

          it('uses the keys of nested includes', async () => {
            for (const options of [{ separate: false }, { separate: true }, { limit: 3 }]) {
              // eslint-disable-next-line no-await-in-loop -- no need to run the queries in parallel
              const teams = await vars.Team.findAll({
                attributes: ['name'],
                include: [
                  {
                    association: vars.teamUsers,
                    attributes: userAttributes,
                    include: [{ association: vars.tasks, attributes: taskAttributes, ...separate }],
                    ...options,
                  },
                ],
                minifyAliases,
              });

              const results = toPlain(teams[0].get('users') as Model[]);
              expect(
                results.map(({ name, code, tasks }) => ({ name, code, tasks })),
              ).to.have.deep.members(
                users.map(({ name, otherCode, otherTaskCode }) => ({
                  name,
                  code: otherCode,
                  tasks: getTasks(name, otherTaskCode),
                })),
              );
            }
          });

          it('uses the foreign key if the association getter is called with several instances', async () => {
            const instances = await vars.User.findAll(findOptions);
            const options = { minifyAliases, order: ['title'], ...(limit && { limit }) };

            const results = await Promise.all([
              vars.tasks.get(instances, { ...options, attributes: taskAttributes }),
              vars.tasks.get(instances, { ...options, scope: 'replaced' }),
              vars.notes.get(instances, options),
            ]);
            for (const result of results) {
              expect(toPlainEntries(result)).to.deep.equal(
                users.map(({ name, otherTaskCode }) => [name, getTasks(name, otherTaskCode)]),
              );
            }

            const result = await vars.tasks.get(instances, { ...options, attributes: ['title'] });
            expect(toPlainEntries(result)).to.deep.equal(
              users.map(({ name }) => [name, getTasks(name, name)]),
            );
          });
        });
      }

      it('uses the source key of a parent that is selected in a subquery', async () => {
        const results = await vars.User.findAll({
          ...findOptions,
          attributes: ['id', ...userAttributes],
          include: [
            { association: vars.tasks, attributes: ['title'], separate: true, order: ['title'] },
            { association: 'team', attributes: ['name'] },
          ],
          limit: 2,
          subQuery: true,
        } as FindOptions);

        expect(
          results.map(user => (user.get('tasks') as Model[]).map(task => task.get('title'))),
        ).to.deep.equal([
          ['a1', 'a2'],
          ['b1', 'b2'],
        ]);
      });

      it('supports names that only differ in case', async () => {
        const results = await vars.User.findAll({
          ...findOptions,
          attributes: ['name', ['otherCode', 'CODE']],
          include: [
            {
              association: vars.tasks,
              attributes: ['title', ['otherCode', 'USERCODE']],
              separate: true,
              order: ['title'],
            },
          ],
        });

        expect(
          results.map(user => [
            user.get('CODE'),
            (user.get('tasks') as Model[]).map(task => [task.get('title'), task.get('USERCODE')]),
          ]),
        ).to.deep.equal(
          users.map(({ name, otherCode, otherTaskCode }) => [
            otherCode,
            [`${name}1`, `${name}2`].map(title => [title, otherTaskCode]),
          ]),
        );
      });

      it('supports aggregates in a grouped query', async () => {
        const instances = await vars.User.findAll(findOptions);
        const getGroups = async (columnName: string) => {
          return toPlainEntries(
            await vars.tasks.get(instances, {
              attributes: [
                [fn('MAX', col('title')), 'title'],
                [fn('MAX', col(columnName)), 'userCode'],
              ],
              group: [col('owner_code')],
              minifyAliases,
            }),
          );
        };

        expect(await getGroups('otherCode')).to.deep.equal(
          users.map(({ name, otherTaskCode }) => [
            name,
            [{ title: `${name}2`, userCode: otherTaskCode }],
          ]),
        );
        expect(await getGroups('owner_code')).to.deep.equal(
          users.map(({ name }) => [name, [{ title: `${name}2`, userCode: name }]]),
        );
      });
    });
  }

  it('supports keys whose database value must be parsed', async () => {
    const switches = await vars.Switch.findAll({
      attributes: [['isLocked', 'isOn']],
      include: [
        {
          association: vars.lamps,
          attributes: ['title', ['isBroken', 'isOn']],
          separate: true,
        },
      ],
    });

    expect(toPlain(switches)).to.have.deep.members([
      { isOn: false, lamps: [{ title: 'on', isOn: false }] },
      { isOn: true, lamps: [{ title: 'off', isOn: true }] },
    ]);
  });

  it('does not add the keys to the instances that hooks receive', async () => {
    const attributeNames = new Set<string>();
    const removeListeners = [vars.User, vars.Task].map(model =>
      model.hooks.addListener('afterFind', instances => {
        for (const instance of instances as Model[]) {
          for (const name of Object.keys(instance.get())) {
            attributeNames.add(name);
          }
        }
      }),
    );

    try {
      await vars.User.findAll({
        attributes: userAttributes,
        include: [{ association: vars.tasks, attributes: taskAttributes, separate: true }],
      });
    } finally {
      for (const removeListener of removeListeners) {
        removeListener();
      }
    }

    expect([...attributeNames]).to.have.members(['id', 'name', 'code', 'title', 'userCode']);
  });

  it('does not add the keys to raw rows', async () => {
    const rows = await vars.User.findAll({
      attributes: userAttributes,
      include: [{ association: vars.tasks, attributes: taskAttributes, separate: true }],
      order: ['name'],
      raw: true,
    });

    expect(rows).to.deep.equal(users.map(({ name, otherCode }) => ({ name, code: otherCode })));
  });
});
