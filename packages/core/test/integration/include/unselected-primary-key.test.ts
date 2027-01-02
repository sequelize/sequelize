import type { FindOptions } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

describe('Include', () => {
  describe('with a limit, if the primary key has another column name and is not selected', () => {
    setResetMode('none');

    const vars = beforeAll2(async () => {
      const options = { timestamps: false };
      const id = { type: DataTypes.INTEGER, primaryKey: true };
      const title = DataTypes.STRING;
      const User = sequelize.define(
        'User',
        {
          id: { ...id, columnName: 'user_id' },
          name: DataTypes.STRING,
          position: DataTypes.INTEGER,
        },
        options,
      );
      const Member = sequelize.define(
        'Member',
        {
          region: { ...id, columnName: 'region_no' },
          number: { ...id, columnName: 'member_no' },
          name: DataTypes.STRING,
        },
        options,
      );
      const Task = sequelize.define('Task', { id, title }, options);
      const Profile = sequelize.define('Profile', { id, title }, options);
      const Team = sequelize.define('Team', { id, title }, options);
      const Group = sequelize.define('Group', { id, title }, options);

      User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });
      User.hasOne(Profile, { as: 'profile', foreignKey: 'userId' });
      User.belongsTo(Team, { as: 'team', foreignKey: 'teamId' });
      const groups = User.belongsToMany(Group, { as: 'groups', through: 'UserGroups' });
      Member.hasMany(Task, {
        as: 'tasks',
        sourceKey: 'number',
        foreignKey: 'memberNumber',
        foreignKeyConstraints: false,
      });

      await sequelize.sync({ force: true });

      const keys = [1, 2, 3];
      const children = keys.map(key => ({
        id: key,
        title: `child of ${key}`,
        userId: key,
        memberNumber: key,
      }));
      await Team.bulkCreate(children);
      await Group.bulkCreate(children);
      await User.bulkCreate(
        keys.map(key => ({ id: key, name: `user ${key}`, position: -key, teamId: key })),
      );
      await Member.bulkCreate(keys.map(key => ({ region: 1, number: key, name: `member ${key}` })));
      await Task.bulkCreate(children);
      await Profile.bulkCreate(children);
      await groups.throughModel.bulkCreate(keys.map(key => ({ userId: key, groupId: key })));

      return { User, Member };
    });

    for (const minifyAliases of [false, true]) {
      describe(`with minifyAliases ${minifyAliases}`, () => {
        for (const association of ['tasks', 'profile', 'team', 'groups']) {
          it(`returns the raw rows of "${association}", ordered by the key`, async () => {
            const options: FindOptions = {
              attributes: ['name'],
              include: [{ association, attributes: ['title'] }],
              order: [['id', 'DESC']],
              minifyAliases,
              raw: true,
            };
            const allRows = await vars.User.findAll(options);
            const rows = await vars.User.findAll({ ...options, limit: 2, subQuery: true });

            expect(rows).to.have.length(2);
            for (const [index, key] of [3, 2].entries()) {
              expect(rows[index]).to.deep.include({
                ...allRows[index],
                id: key,
                name: `user ${key}`,
                [`${association}.title`]: `child of ${key}`,
              });
            }
          });
        }

        it('orders by the key if another value is selected under the name of its column', async () => {
          const rows = await vars.User.findAll({
            attributes: ['name', ['position', 'user_id']],
            include: [{ association: 'tasks', attributes: ['title'] }],
            order: [['id', 'DESC']],
            limit: 2,
            minifyAliases,
            raw: true,
          });

          expect(rows).to.deep.equal([
            { id: 3, name: 'user 3', user_id: -3, 'tasks.title': 'child of 3' },
            { id: 2, name: 'user 2', user_id: -2, 'tasks.title': 'child of 2' },
          ]);
        });

        it('returns instances if the primary key is composite', async () => {
          const members = await vars.Member.findAll({
            attributes: ['name'],
            include: [{ association: 'tasks', attributes: ['title'] }],
            order: [['number', 'DESC']],
            limit: 2,
            minifyAliases,
          });

          expect(
            members.map(member => {
              const { name, tasks }: any = member.get({ plain: true });

              return { name, titles: tasks.map((task: any) => task.title) };
            }),
          ).to.deep.equal([
            { name: 'member 3', titles: ['child of 3'] },
            { name: 'member 2', titles: ['child of 2'] },
          ]);
        });
      });
    }
  });
});
