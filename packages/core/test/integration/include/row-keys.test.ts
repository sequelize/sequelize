import type { FindOptions, Model, ModelStatic } from '@sequelize/core';
import { DataTypes, col, fn, literal } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

describe('Include', () => {
  describe('if another value is selected under the name of a key', () => {
    setResetMode('none');

    const vars = beforeAll2(async () => {
      const name = DataTypes.STRING;
      const number = DataTypes.INTEGER;
      const options = { timestamps: false };

      const Team = sequelize.define('Team', { name, number }, options);
      const User = sequelize.define(
        'User',
        { id: { type: number, primaryKey: true, columnName: 'user_id' }, name, number },
        options,
      );
      const Task = sequelize.define(
        'Task',
        { name, number },
        {
          ...options,
          scopes: {
            numberAsId: { attributes: [['number', 'id'], 'name'] },
            includeNumberAsId: {
              attributes: { exclude: ['number', 'userId'], include: [['number', 'id']] },
            },
          },
        },
      );
      const Profile = sequelize.define('Profile', { name, number }, options);
      const Tag = sequelize.define('Tag', { name, number }, options);
      const UserTag = sequelize.define('UserTag', { number }, options);

      Team.hasMany(User, { as: 'users', foreignKey: 'teamId', inverse: { as: 'team' } });
      User.hasMany(Task, { as: 'tasks', foreignKey: 'userId', inverse: { as: 'user' } });
      User.hasOne(Profile, { as: 'profile', foreignKey: 'userId' });
      User.belongsToMany(Tag, {
        as: 'tags',
        through: UserTag,
        foreignKey: 'userId',
        otherKey: 'tagId',
      });

      const Seat = sequelize.define(
        'Seat',
        {
          row: { type: DataTypes.STRING(10), primaryKey: true },
          place: { type: DataTypes.STRING(10), primaryKey: true, columnName: 'seat_place' },
          code: { type: number, allowNull: false, unique: true },
          name,
          color: DataTypes.STRING,
        },
        options,
      );
      const Ticket = sequelize.define('Ticket', { name }, options);
      Seat.hasMany(Ticket, { as: 'tickets', sourceKey: 'code', foreignKey: 'seatCode' });
      Team.hasMany(Seat, { as: 'seats', foreignKey: 'teamId' });

      const Room = sequelize.define(
        'Room',
        { code: { type: number, allowNull: false, unique: true }, name, number },
        { ...options, noPrimaryKey: true },
      );
      const Desk = sequelize.define('Desk', { name }, options);
      Room.hasMany(Desk, { as: 'desks', sourceKey: 'code', foreignKey: 'roomCode' });

      await sequelize.sync({ force: true });

      const team1 = await Team.create({ name: 'team 1', number: null });
      const team2 = await Team.create({ name: 'team 2', number: 5 });
      await User.bulkCreate([
        { id: 1, name: 'user 1', number: 7, teamId: team1.get('id') },
        { id: 2, name: 'user 2', number: 7, teamId: team1.get('id') },
        { id: 3, name: 'user 3', number: null, teamId: team2.get('id') },
      ]);
      await Task.bulkCreate([
        { name: 'task 1', number: null, userId: 1 },
        { name: 'task 2', number: 5, userId: 1 },
        { name: 'task 3', number: 5, userId: 2 },
        { name: 'task 4', number: 5, userId: 2 },
      ]);
      await Profile.bulkCreate([
        { name: 'profile 1', number: null, userId: 1 },
        { name: 'profile 2', number: 5, userId: 2 },
      ]);
      const tag1 = await Tag.create({ name: 'tag 1', number: 5 });
      const tag2 = await Tag.create({ name: 'tag 2', number: 5 });
      await UserTag.bulkCreate([
        { userId: 1, tagId: tag1.get('id'), number: null },
        { userId: 1, tagId: tag2.get('id'), number: 5 },
        { userId: 2, tagId: tag2.get('id'), number: 5 },
      ]);
      await Seat.bulkCreate(
        [
          { row: '1', place: '23', code: 1, name: 'seat 1' },
          { row: '12', place: '3', code: 2, name: 'seat 2' },
          { row: '1', place: '2,3', code: 3, name: 'seat 3' },
          { row: '1,2', place: '3', code: 4, name: 'seat 4' },
        ].map(seat => ({ ...seat, color: 'red', teamId: team1.get('id') })),
      );
      await Ticket.bulkCreate([
        { name: 'ticket 1', seatCode: 1 },
        { name: 'ticket 2', seatCode: 2 },
        { name: 'ticket 3', seatCode: 3 },
        { name: 'ticket 4', seatCode: 4 },
      ]);
      await Room.bulkCreate([
        { code: 1, name: 'room 1', number: 5 },
        { code: 2, name: 'room 2', number: 5 },
      ]);
      await Desk.bulkCreate([
        { name: 'desk 1', roomCode: 1 },
        { name: 'desk 2', roomCode: 2 },
      ]);

      return { Room, Seat, Task, Team, User };
    });

    async function findAll(model: ModelStatic<Model>, options: FindOptions): Promise<object[]> {
      const rows = await model.findAll(options);

      return rows.map(row => row.get({ plain: true }));
    }

    const users = [
      {
        id: 7,
        name: 'user 1',
        tasks: [
          { id: null, name: 'task 1' },
          { id: 5, name: 'task 2' },
        ],
        profile: { id: null, name: 'profile 1' },
        tags: [
          { id: 5, name: 'tag 1', UserTag: { tagId: null, userId: null } },
          { id: 5, name: 'tag 2', UserTag: { tagId: 5, userId: 5 } },
        ],
      },
      {
        id: 7,
        name: 'user 2',
        tasks: [
          { id: 5, name: 'task 3' },
          { id: 5, name: 'task 4' },
        ],
        profile: { id: 5, name: 'profile 2' },
        tags: [{ id: 5, name: 'tag 2', UserTag: { tagId: 5, userId: 5 } }],
      },
      { id: null, name: 'user 3', tasks: [], profile: null, tags: [] },
    ];

    const userOptions = {
      attributes: [['number', 'id'], 'name'],
      include: [
        { association: 'tasks', attributes: [['number', 'id'], 'name'] },
        { association: 'profile', attributes: [['number', 'id'], 'name'] },
        {
          association: 'tags',
          attributes: [['number', 'id'], 'name'],
          through: {
            attributes: [
              ['number', 'tagId'],
              ['number', 'userId'],
            ],
          },
        },
      ],
    } satisfies FindOptions;

    for (const options of [
      {},
      { minifyAliases: true },
      { limit: 3 },
      { limit: 3, minifyAliases: true },
    ]) {
      describe(`with options ${JSON.stringify(options)}`, () => {
        it('returns all the rows with their own associations', async () => {
          const rows = await findAll(vars.User, {
            ...options,
            ...userOptions,
            include: [
              ...userOptions.include,
              { association: 'team', attributes: [['number', 'id'], 'name'] },
            ],
            order: ['name', ['tasks', 'name'], ['tags', 'name']],
          });

          expect(rows).to.deep.equal([
            { ...users[0], team: { id: null, name: 'team 1' } },
            { ...users[1], team: { id: null, name: 'team 1' } },
            { ...users[2], team: { id: 5, name: 'team 2' } },
          ]);
        });

        it('returns all the rows of an include with their own associations', async () => {
          const rows = await findAll(vars.Team, {
            ...options,
            attributes: ['name'],
            include: [{ association: 'users', ...userOptions }],
            order: [
              'name',
              ['users', 'name'],
              ['users', 'tasks', 'name'],
              ['users', 'tags', 'name'],
            ],
          });

          expect(rows).to.deep.equal([
            { name: 'team 1', users: users.slice(0, 2) },
            { name: 'team 2', users: users.slice(2) },
          ]);
        });

        it('returns the associations of a required parent', async () => {
          const rows = await findAll(vars.Task, {
            ...options,
            attributes: ['name'],
            include: [
              {
                association: 'user',
                attributes: userOptions.attributes,
                include: userOptions.include.map(include => ({ ...include, required: true })),
                required: true,
              },
            ],
            order: [
              ['user', 'id', 'DESC'],
              'name',
              ['user', 'tasks', 'name'],
              ['user', 'tags', 'name'],
            ],
          });

          expect(rows).to.deep.equal(
            [
              { name: 'task 3', user: users[1] },
              { name: 'task 4', user: users[1] },
              { name: 'task 1', user: users[0] },
              { name: 'task 2', user: users[0] },
            ].slice(0, options.limit),
          );
        });

        it('returns all the rows of a model with a composite primary key', async () => {
          const findOptions = {
            ...options,
            include: [{ association: 'tickets', attributes: ['name'] }],
            order: ['name'],
          } satisfies FindOptions;
          const seats = [1, 2, 3, 4]
            .map(number => ({ name: `seat ${number}`, tickets: [{ name: `ticket ${number}` }] }))
            .slice(0, options.limit);

          expect(
            await findAll(vars.Seat, { ...findOptions, attributes: [['color', 'place'], 'name'] }),
          ).to.deep.equal(seats.map(seat => ({ ...seat, place: 'red' })));
          expect(await findAll(vars.Seat, { ...findOptions, attributes: ['name'] })).to.deep.equal(
            seats,
          );
        });

        it('returns all the rows of an include with a composite primary key', async () => {
          const rows = await findAll(vars.Team, {
            ...options,
            attributes: ['name'],
            include: [{ association: 'seats', attributes: [['color', 'place'], 'name'] }],
            order: ['name', ['seats', 'name']],
          });

          expect(rows).to.deep.equal([
            {
              name: 'team 1',
              seats: ['seat 1', 'seat 2', 'seat 3', 'seat 4'].map(name => ({ place: 'red', name })),
            },
            { name: 'team 2', seats: [] },
          ]);
        });

        it('returns all the rows of a model with a unique key and no primary key', async () => {
          const findOptions = {
            ...options,
            include: [{ association: 'desks', attributes: ['name'] }],
            order: ['name'],
          } satisfies FindOptions;

          expect(
            await findAll(vars.Room, { ...findOptions, attributes: [['number', 'code'], 'name'] }),
          ).to.deep.equal([
            { code: 5, name: 'room 1', desks: [{ name: 'desk 1' }] },
            { code: 5, name: 'room 2', desks: [{ name: 'desk 2' }] },
          ]);
          expect(await findAll(vars.Room, { ...findOptions, attributes: ['name'] })).to.deep.equal([
            { name: 'room 1', desks: [{ name: 'desk 1' }] },
            { name: 'room 2', desks: [{ name: 'desk 2' }] },
          ]);
        });
      });
    }

    it('returns all the rows if a literal has the name of the key', async () => {
      const quote = (identifier: string) => sequelize.queryGenerator.quoteIdentifier(identifier);

      const rows = await findAll(vars.User, {
        attributes: [literal(`${quote('User')}.${quote('number')} AS ${quote('id')}`), 'name'],
        include: [
          {
            association: 'tasks',
            attributes: [
              literal(`${quote('tasks')}.${quote('number')} AS ${quote('tasks.id')}`),
              'name',
            ],
          },
        ],
        order: ['name', ['tasks', 'name']],
      });

      expect(rows).to.deep.equal([
        { name: 'user 1', tasks: [{ name: 'task 1' }, { name: 'task 2' }] },
        { name: 'user 2', tasks: [{ name: 'task 3' }, { name: 'task 4' }] },
        { name: 'user 3', tasks: [] },
      ]);
    });

    it('returns the key if the name of a literal ends with the name of the key', async () => {
      const rows = await findAll(vars.User, {
        attributes: ['id', literal(`1 AS ${sequelize.queryGenerator.quoteIdentifier('other-id')}`)],
        include: [{ association: 'tasks', attributes: ['name'] }],
        order: ['name', ['tasks', 'name']],
      });

      expect(rows).to.deep.equal([
        { id: 1, tasks: [{ name: 'task 1' }, { name: 'task 2' }] },
        { id: 2, tasks: [{ name: 'task 3' }, { name: 'task 4' }] },
        { id: 3, tasks: [] },
      ]);
    });

    for (const scope of ['numberAsId', 'includeNumberAsId']) {
      it(`returns all the rows of an include with the scope ${scope}`, async () => {
        const rows = await findAll(vars.User, {
          attributes: ['name'],
          include: [{ model: vars.Task.withScope(scope), as: 'tasks' }],
          order: ['name', ['tasks', 'name']],
        });

        expect(rows).to.deep.equal(users.map(({ name, tasks }) => ({ name, tasks })));
      });
    }

    it('returns all the rows of a separate include with their own associations', async () => {
      const rows = await findAll(vars.Team, {
        attributes: ['id', 'name'],
        include: [
          {
            association: 'users',
            attributes: [...userOptions.attributes, 'teamId'],
            include: userOptions.include,
            order: [['number', 'DESC'], 'name', ['tasks', 'name'], ['tags', 'name']],
            separate: true,
          },
        ],
        order: ['name'],
      });

      expect(rows).to.containSubset([
        { name: 'team 1', users: users.slice(0, 2) },
        { name: 'team 2', users: users.slice(2) },
      ]);
    });

    it('returns the other value if its name only differs in case', async () => {
      const rows = await findAll(vars.User, {
        attributes: [['number', 'ID'], 'name'],
        include: [{ association: 'tasks', attributes: ['name'] }],
        order: ['name', ['tasks', 'name']],
      });

      expect(rows).to.deep.equal([
        { ID: 7, name: 'user 1', tasks: [{ name: 'task 1' }, { name: 'task 2' }] },
        { ID: 7, name: 'user 2', tasks: [{ name: 'task 3' }, { name: 'task 4' }] },
        { ID: null, name: 'user 3', tasks: [] },
      ]);
    });

    it('does not use a name that is already selected', async () => {
      const rows = await findAll(vars.User, {
        attributes: [
          ['number', 'id'],
          ['number', 'ROW_KEY_1'],
        ],
        include: [{ association: 'tasks', attributes: ['name'] }],
        order: ['name', ['tasks', 'name']],
      });

      expect(rows).to.deep.equal([
        { id: 7, ROW_KEY_1: 7, tasks: [{ name: 'task 1' }, { name: 'task 2' }] },
        { id: 7, ROW_KEY_1: 7, tasks: [{ name: 'task 3' }, { name: 'task 4' }] },
        { id: null, ROW_KEY_1: null, tasks: [] },
      ]);
    });

    it('does not expose the key after a reload', async () => {
      const user = await vars.User.findOne({
        include: [{ association: 'tasks', attributes: [['number', 'id'], 'name'] }],
        order: ['name', ['tasks', 'name']],
        rejectOnEmpty: true,
      });

      await user.reload({ order: [['tasks', 'name']] });

      expect(user.get({ plain: true })).to.deep.equal({
        id: 1,
        name: 'user 1',
        number: 7,
        teamId: user.get('teamId'),
        tasks: users[0].tasks,
      });
    });

    it('does not add the key to raw rows', async () => {
      const findOptions = {
        attributes: [['number', 'id'], 'name'],
        include: [{ association: 'tasks', attributes: [['number', 'id'], 'name'] }],
        order: ['name', ['tasks', 'name']],
        limit: 1,
        subQuery: false,
        raw: true,
      } satisfies FindOptions;

      expect(await vars.User.findAll(findOptions)).to.deep.equal([
        { id: 7, name: 'user 1', 'tasks.id': null, 'tasks.name': 'task 1' },
      ]);
      expect(await vars.User.findAll({ ...findOptions, nest: true })).to.deep.equal([
        { id: 7, name: 'user 1', tasks: { id: null, name: 'task 1' } },
      ]);
    });

    it('returns all the rows of a grouped query if the key is part of the group', async () => {
      const rows = await findAll(vars.User, {
        attributes: [['number', 'id'], 'name'],
        include: [{ association: 'tasks', attributes: [['number', 'id'], 'name'] }],
        group: [
          col('User.user_id'),
          col('User.number'),
          col('User.name'),
          'tasks.id',
          'tasks.number',
          'tasks.name',
        ],
        order: ['name', ['tasks', 'name']],
      });

      expect(rows).to.deep.equal(users.map(({ id, name, tasks }) => ({ id, name, tasks })));
    });

    it('returns the result of an aggregate of a model without a primary key', async () => {
      const rows = await findAll(vars.Room, {
        attributes: [[fn('MAX', col('desks.name')), 'code']],
        include: [{ association: 'desks', attributes: [] }],
      });

      expect(rows).to.deep.equal([{ code: 'desk 2' }]);
    });

    it('rejects a grouped query that would merge rows, as the key is not part of the group', async () => {
      const findOptions = {
        attributes: ['row', ['color', 'place']],
        include: [{ association: 'tickets', attributes: [] }],
        where: { row: '1' },
      } satisfies FindOptions;

      expect(
        await findAll(vars.Seat, { ...findOptions, group: ['Seat.row', 'Seat.color'] }),
      ).to.deep.equal([{ row: '1', place: 'red' }]);

      await expect(
        vars.Seat.findAll({
          ...findOptions,
          attributes: [...findOptions.attributes, [fn('MAX', col('tickets.name')), 'ticket']],
          group: ['Seat.row', 'Seat.color', 'tickets.name'],
        }),
      ).to.be.rejectedWith(
        'Could not tell the rows of Seat apart, because the query does not select its key (row, place).',
      );
    });
  });
});
