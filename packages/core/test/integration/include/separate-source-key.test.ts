import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { Attribute, HasMany, NotNull, Unique } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize } from '../../support.js';
import { setResetMode } from '../support.js';

describe('separate includes whose source key is not selected', () => {
  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    class Team extends Model<InferAttributes<Team>, InferCreationAttributes<Team>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      declare title: string | null;

      @HasMany(() => User, { foreignKey: 'teamId', foreignKeyConstraints: false })
      declare users?: NonAttribute<User[]>;
    }

    class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      declare name: string | null;

      @Attribute({ type: DataTypes.STRING(50), columnName: 'user_code' })
      @NotNull
      @Unique
      declare code: string;

      @Attribute(DataTypes.VIRTUAL(DataTypes.STRING))
      declare label: CreationOptional<string>;

      @Attribute(DataTypes.INTEGER)
      declare teamId: number | null;

      @HasMany(() => Task, { foreignKey: 'userId', foreignKeyConstraints: false })
      declare tasks?: NonAttribute<Task[]>;

      @HasMany(() => Note, {
        foreignKey: 'userCode',
        sourceKey: 'code',
        foreignKeyConstraints: false,
      })
      declare notes?: NonAttribute<Note[]>;
    }

    class Task extends Model<InferAttributes<Task>, InferCreationAttributes<Task>> {
      @Attribute(DataTypes.STRING)
      declare title: string | null;

      @Attribute(DataTypes.INTEGER)
      declare userId: number | null;
    }

    class Note extends Model<InferAttributes<Note>, InferCreationAttributes<Note>> {
      @Attribute(DataTypes.STRING)
      declare title: string | null;

      @Attribute(DataTypes.STRING(50))
      declare userCode: string | null;
    }

    sequelize.addModels([Team, User, Task, Note]);
    await sequelize.sync({ force: true });

    return { Team, User, Task, Note };
  });

  beforeEach(async () => {
    const { Team, User, Task, Note } = vars;
    await Team.create({ id: 1, title: 'team' });
    await User.bulkCreate([
      { id: 1, name: 'a', code: 'code-a', teamId: 1 },
      { id: 2, name: 'b', code: 'code-b', teamId: 1 },
    ]);
    await Task.bulkCreate([
      { title: 'task-a', userId: 1 },
      { title: 'task-b', userId: 2 },
    ]);
    await Note.bulkCreate([
      { title: 'note-a', userCode: 'code-a' },
      { title: 'note-b', userCode: 'code-b' },
    ]);
  });

  it('loads the associated rows of a model with a virtual attribute', async () => {
    const users = await vars.User.findAll({
      attributes: ['name'],
      include: [
        { association: 'tasks', attributes: ['title'], separate: true },
        { association: 'notes', attributes: ['title'], separate: true },
      ],
      order: [['name', 'ASC']],
    });

    expect(
      users.map(user => [user.name, user.tasks![0].title, user.notes![0].title]),
    ).to.deep.equal([
      ['a', 'task-a', 'note-a'],
      ['b', 'task-b', 'note-b'],
    ]);
  });

  it('loads the associated rows of an included model', async () => {
    const team = await vars.Team.findOne({
      attributes: ['title'],
      include: [
        {
          association: 'users',
          attributes: ['name'],
          include: [{ association: 'notes', attributes: ['title'], separate: true }],
        },
      ],
      rejectOnEmpty: true,
    });

    expect(team.users!.map(user => [user.name, user.notes![0].title])).to.have.deep.members([
      ['a', 'note-a'],
      ['b', 'note-b'],
    ]);
  });

  it('loads the associated rows if the source key is only selected under an alias', async () => {
    const users = await vars.User.findAll({
      attributes: ['name', ['id', 'uid']],
      include: [{ association: 'tasks', attributes: ['title'], separate: true }],
      order: [['name', 'ASC']],
    });

    expect(
      users.map(user => [user.name, user.get('uid' as any), user.tasks![0].title]),
    ).to.deep.equal([
      ['a', 1, 'task-a'],
      ['b', 2, 'task-b'],
    ]);
  });

  it('loads the associated rows of an included model if the source key is only selected under an alias', async () => {
    const team = await vars.Team.findOne({
      attributes: ['title'],
      include: [
        {
          association: 'users',
          attributes: ['name', ['id', 'uid']],
          include: [{ association: 'tasks', attributes: ['title'], separate: true }],
        },
      ],
      rejectOnEmpty: true,
    });

    expect(team.users!.map(user => [user.name, user.tasks![0].title])).to.have.deep.members([
      ['a', 'task-a'],
      ['b', 'task-b'],
    ]);
  });

  it('loads the associated rows if the foreign key is only selected under an alias', async () => {
    const users = await vars.User.findAll({
      attributes: ['name'],
      include: [{ association: 'tasks', attributes: ['title', ['userId', 'uid']], separate: true }],
      order: [['name', 'ASC']],
    });

    expect(users.map(user => [user.name, user.tasks![0].title])).to.deep.equal([
      ['a', 'task-a'],
      ['b', 'task-b'],
    ]);
  });

  it('loads the associated rows if the scope of the included model excludes the foreign key', async () => {
    const { User, Task } = vars;
    Task.addScope('withoutForeignKey', { attributes: { exclude: ['userId'] } });

    const results = await Promise.all(
      [{ separate: true }, { limit: 1 }].map(async options =>
        User.findAll({
          include: [{ model: Task.withScope('withoutForeignKey'), as: 'tasks', ...options }],
          order: [['name', 'ASC']],
        }),
      ),
    );

    for (const users of results) {
      expect(users.map(user => [user.name, user.tasks![0].title])).to.deep.equal([
        ['a', 'task-a'],
        ['b', 'task-b'],
      ]);
    }
  });
});
