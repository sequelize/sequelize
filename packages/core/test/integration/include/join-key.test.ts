import type { FindAttributeOptions, Model } from '@sequelize/core';
import { DataTypes, col, fn, literal } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

describe('Include', () => {
  describe('join key of a parent that is selected in a subquery', () => {
    setResetMode('none');

    const vars = beforeAll2(async () => {
      const User = sequelize.define(
        'User',
        {
          uuid: { type: DataTypes.STRING, allowNull: false, unique: true, columnName: 'user_uuid' },
          otherUuid: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Team = sequelize.define(
        'Team',
        { name: { type: DataTypes.STRING, allowNull: false, unique: true } },
        { timestamps: false },
      );
      const Task = sequelize.define('Task', { title: DataTypes.STRING }, { timestamps: false });
      const Profile = sequelize.define('Profile', { bio: DataTypes.STRING }, { timestamps: false });

      const tasks = User.hasMany(Task, {
        as: 'tasks',
        sourceKey: 'uuid',
        foreignKey: 'userUuid',
      });
      const profile = User.hasOne(Profile, {
        as: 'profile',
        sourceKey: 'uuid',
        foreignKey: 'userUuid',
      });
      const team = User.belongsTo(Team, {
        as: 'team',
        targetKey: 'name',
        foreignKey: { name: 'teamName', columnName: 'team_name' },
      });
      const users = Team.hasMany(User, {
        as: 'users',
        sourceKey: 'name',
        foreignKey: { name: 'teamName', columnName: 'team_name' },
      });
      User.belongsTo(User, { as: 'manager', foreignKey: 'managerId' });

      await sequelize.sync({ force: true });

      await Team.bulkCreate([{ name: 'a' }, { name: 'b' }]);
      const managerA = await User.create({ uuid: 'a', otherUuid: 'b', teamName: 'a' });
      const managerB = await User.create({ uuid: 'b', otherUuid: 'a', teamName: 'b' });
      await User.create({ uuid: 'c', otherUuid: 'a', managerId: managerA.get('id') });
      await User.create({ uuid: 'd', otherUuid: 'b', managerId: managerB.get('id') });
      await Task.bulkCreate([
        { title: 'a', userUuid: 'a' },
        { title: 'b', userUuid: 'b' },
      ]);
      await Profile.bulkCreate([
        { bio: 'a', userUuid: 'a' },
        { bio: 'b', userUuid: 'b' },
      ]);

      return {
        Team,
        User,
        tasks,
        users,
        managerIds: [managerA.get('id'), managerB.get('id')],
        include: [
          { association: tasks, attributes: ['title'] },
          { association: profile, attributes: ['bio'] },
          { association: team, attributes: ['name'] },
        ],
      };
    });

    const otherValues: FindAttributeOptions = [
      'id',
      ['otherUuid', 'uuid'],
      ['otherUuid', 'sourceKey_uuid'],
      ['otherUuid', 'teamName'],
    ];

    function getRelatedValues(user: Model): Record<string, unknown> {
      const { uuid, tasks, profile, team }: any = user.get({ plain: true });

      return { uuid, tasks, profile, team };
    }

    for (const minifyAliases of [false, true]) {
      describe(`with minifyAliases ${minifyAliases}`, () => {
        it('is not replaced by other values that are selected under its name', async () => {
          const users = await vars.User.findAll({
            attributes: otherValues,
            include: vars.include,
            where: { id: vars.managerIds },
            order: ['id'],
            limit: 2,
            minifyAliases,
          });

          expect(users.map(getRelatedValues)).to.deep.equal([
            { uuid: 'b', tasks: [{ title: 'a' }], profile: { bio: 'a' }, team: { name: 'a' } },
            { uuid: 'a', tasks: [{ title: 'b' }], profile: { bio: 'b' }, team: { name: 'b' } },
          ]);
        });

        it('is not replaced by other values that a nested parent selects under its name', async () => {
          const users = await vars.User.findAll({
            attributes: ['id'],
            include: [
              {
                association: 'manager',
                attributes: otherValues,
                required: true,
                include: vars.include,
              },
            ],
            order: ['id'],
            limit: 2,
            minifyAliases,
          });

          expect(users.map(user => getRelatedValues(user.get('manager') as Model))).to.deep.equal([
            { uuid: 'b', tasks: [{ title: 'a' }], profile: { bio: 'a' }, team: { name: 'a' } },
            { uuid: 'a', tasks: [{ title: 'b' }], profile: { bio: 'b' }, team: { name: 'b' } },
          ]);
        });

        it('is not replaced by a literal that has its name', async () => {
          const quote = (name: string) => sequelize.queryGenerator.quoteIdentifier(name);
          const users = await vars.User.findAll({
            attributes: [
              'id',
              literal(`${quote('User')}.${quote('otherUuid')} AS ${quote('uuid')}`),
            ],
            include: [
              { association: vars.tasks, attributes: ['title'] },
              {
                association: 'manager',
                attributes: [
                  'id',
                  literal(`${quote('manager')}.${quote('otherUuid')} AS ${quote('manager.uuid')}`),
                ],
                required: true,
                include: [{ association: vars.tasks, attributes: ['title'] }],
              },
            ],
            order: ['id'],
            limit: 2,
            minifyAliases,
          });

          expect(users.map(user => getRelatedValues(user).tasks)).to.deep.equal([[], []]);
          expect(
            users.map(user => getRelatedValues(user.get('manager') as Model).tasks),
          ).to.deep.equal([[{ title: 'a' }], [{ title: 'b' }]]);
        });

        it('does not have to be selected by a nested parent', async () => {
          const users = await vars.User.findAll({
            attributes: ['id'],
            include: [
              {
                association: 'manager',
                attributes: ['id'],
                required: true,
                include: vars.include,
              },
            ],
            order: ['id'],
            limit: 2,
            minifyAliases,
          });

          expect(users.map(user => getRelatedValues(user.get('manager') as Model))).to.deep.equal([
            {
              uuid: undefined,
              tasks: [{ title: 'a' }],
              profile: { bio: 'a' },
              team: { name: 'a' },
            },
            {
              uuid: undefined,
              tasks: [{ title: 'b' }],
              profile: { bio: 'b' },
              team: { name: 'b' },
            },
          ]);
        });

        it('is not replaced by other values that a separate include with a limit selects under its name', async () => {
          const teams = await vars.Team.findAll({
            include: [
              {
                association: vars.users,
                attributes: ['id', ['otherUuid', 'uuid']],
                include: [{ association: vars.tasks, attributes: ['title'] }],
                separate: true,
                limit: 1,
              },
            ],
            order: ['name'],
            minifyAliases,
          });

          expect(
            teams.map(team => getRelatedValues((team.get('users') as Model[])[0]).tasks),
          ).to.deep.equal([[{ title: 'a' }], [{ title: 'b' }]]);
        });

        it('can be selected as an aggregate in a grouped query', async () => {
          const users = await vars.User.findAll({
            attributes: ['id'],
            include: [
              {
                association: 'manager',
                attributes: ['id', [fn('MAX', col('manager.user_uuid')), 'uuid']],
                required: true,
                include: [{ association: vars.tasks, attributes: ['title'] }],
              },
            ],
            group: [col('User.id'), col('manager.id')],
            order: ['id'],
            limit: 2,
            minifyAliases,
          });

          expect(
            users.map(user => (user.get('manager') as Model).get({ plain: true })),
          ).to.deep.equal([
            { id: vars.managerIds[0], uuid: 'a', tasks: [{ title: 'a' }] },
            { id: vars.managerIds[1], uuid: 'b', tasks: [{ title: 'b' }] },
          ]);
        });
      });
    }
  });
});
