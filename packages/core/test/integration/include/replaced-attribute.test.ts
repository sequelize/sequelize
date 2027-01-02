import type { FindAttributeOptions, Model } from '@sequelize/core';
import { DataTypes, col, fn } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

describe('Include', () => {
  describe('attribute that is replaced by another value with its name', () => {
    setResetMode('none');

    const vars = beforeAll2(async () => {
      const Team = sequelize.define('Team', {}, { timestamps: false });
      const Task = sequelize.define('Task', { title: DataTypes.STRING }, { timestamps: false });
      const User = sequelize.define(
        'User',
        {
          name: DataTypes.STRING,
          nickname: { type: DataTypes.STRING, columnName: 'nick_name' },
          otherName: DataTypes.STRING,
        },
        {
          timestamps: false,
          scopes: { replaced: { attributes: { include: [['otherName', 'name']] } } },
        },
      );

      User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });
      User.belongsTo(User, { as: 'manager', foreignKey: 'managerId' });
      Team.hasMany(User, { as: 'users', foreignKey: 'teamId' });

      await sequelize.sync({ force: true });

      const teams = [await Team.create(), await Team.create()];
      const manager = await User.create({
        name: 'a',
        nickname: 'a',
        otherName: 'z',
        teamId: teams[0].get('id'),
      });
      await User.create({
        name: 'b',
        nickname: 'b',
        otherName: 'y',
        managerId: manager.get('id'),
        teamId: teams[1].get('id'),
      });
      await Task.bulkCreate([
        { title: 'a', userId: manager.get('id') },
        { title: 'b', userId: manager.get('id') },
      ]);

      return { Team, User };
    });

    function replaceNames(table: string): FindAttributeOptions {
      return {
        include: [
          ['otherName', 'name'],
          [fn('UPPER', col(`${table}.otherName`)), 'nickname'],
        ],
      };
    }

    function getNames(user: unknown): unknown[] {
      return [(user as Model).get('name'), (user as Model).get('nickname')];
    }

    for (const minifyAliases of [false, true]) {
      describe(`with minifyAliases ${minifyAliases}`, () => {
        it('returns the other value without a subquery', async () => {
          const users = await vars.User.findAll({
            attributes: replaceNames('User'),
            include: ['tasks'],
            order: ['nickname'],
            minifyAliases,
          });

          expect(users.map(getNames)).to.deep.equal([
            ['y', 'Y'],
            ['z', 'Z'],
          ]);
        });

        it('returns the other value with a subquery', async () => {
          const users = await vars.User.findAll({
            attributes: replaceNames('User'),
            include: ['tasks'],
            order: ['nickname'],
            limit: 2,
            minifyAliases,
          });

          expect(users.map(getNames)).to.deep.equal([
            ['y', 'Y'],
            ['z', 'Z'],
          ]);
        });

        it('returns the last value of an array of attributes', async () => {
          const users = await vars.User.findAll({
            attributes: [
              'id',
              ['otherName', 'name'],
              'name',
              'nickname',
              ['otherName', 'nickname'],
            ],
            include: ['tasks'],
            order: ['id'],
            limit: 2,
            minifyAliases,
          });

          expect(users.map(getNames)).to.deep.equal([
            ['a', 'z'],
            ['b', 'y'],
          ]);
        });

        it('returns the other value of an include that is joined in a subquery', async () => {
          const users = await vars.User.findAll({
            include: [
              { association: 'manager', attributes: replaceNames('manager'), required: true },
              'tasks',
            ],
            limit: 2,
            minifyAliases,
          });

          expect(users.map(user => getNames(user.get('manager')))).to.deep.equal([['z', 'Z']]);
        });

        it('returns the other value of a separate include with a limit', async () => {
          const teams = await vars.Team.findAll({
            include: [
              {
                association: 'users',
                attributes: replaceNames('User'),
                separate: true,
                limit: 1,
              },
            ],
            order: ['id'],
            minifyAliases,
          });

          expect(teams.map(team => getNames((team.get('users') as Model[])[0]))).to.deep.equal([
            ['z', 'Z'],
            ['y', 'Y'],
          ]);
        });

        it('returns the other value of a scope', async () => {
          const users = await vars.User.withScope('replaced').findAll({
            include: ['tasks'],
            order: ['id'],
            limit: 2,
            minifyAliases,
          });

          expect(users.map(getNames)).to.deep.equal([
            ['z', 'a'],
            ['y', 'b'],
          ]);
        });
      });
    }
  });
});
