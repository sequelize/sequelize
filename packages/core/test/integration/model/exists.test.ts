import { DataTypes, sql } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../support';

describe('Model.exists', () => {
  it('checks an empty table and a model without a primary key without building instances', async () => {
    const Log = sequelize.define('Log', { message: DataTypes.STRING }, { noPrimaryKey: true });
    await Log.sync({ force: true });
    expect(await Log.exists()).to.equal(false);
    await Log.create({ message: 'ready' });

    const build = sinon.spy(Log, 'build');
    try {
      expect(await Log.exists()).to.equal(true);
      expect(await Log.exists({ where: { message: null } })).to.equal(false);
      expect(build).not.to.have.been.called;
    } finally {
      build.restore();
    }

    // @ts-expect-error -- null is not a valid where clause
    await expect(Log.exists({ where: null })).to.be.rejectedWith(
      'Invalid value received for the "where" option',
    );
  });

  it('combines mapped columns, scopes and paranoid filtering on a composite key', async () => {
    const Entry = sequelize.define(
      'Entry',
      {
        number: { type: DataTypes.INTEGER, primaryKey: true, columnName: 'entry_number' },
        revision: { type: DataTypes.INTEGER, primaryKey: true },
      },
      {
        paranoid: true,
        defaultScope: { where: { revision: 1 } },
        scopes: { revised: { where: { revision: 2 }, offset: 10, limit: 0 } },
      },
    );
    await Entry.sync({ force: true });
    const entry = await Entry.create({ number: 7, revision: 2 });
    const filter = { where: { number: 7 } };
    expect(await Entry.exists(filter)).to.equal(false);
    expect(await Entry.withScope('revised').exists(filter)).to.equal(true);
    const noScope = Entry.withoutScope();
    expect(await noScope.exists(filter)).to.equal(true);
    expect(await noScope.exists({ where: { number: 8 } })).to.equal(false);
    await entry.destroy();
    expect(await noScope.exists(filter)).to.equal(false);
    expect(await noScope.exists({ ...filter, paranoid: false })).to.equal(true);
    expect(filter).to.deep.equal({ where: { number: 7 } });
  });

  it('keeps optional joins and filters required nested joins, including soft deletes', async () => {
    const User = sequelize.define('User');
    const Task = sequelize.define('Task');
    const Note = sequelize.define('Note', { text: DataTypes.STRING }, { paranoid: true });
    User.hasMany(Task, { as: 'items', foreignKey: 'ownerId' });
    Task.hasMany(Note, { as: 'items', foreignKey: 'taskId' });
    await sequelize.sync({ force: true });
    const user = await User.create();
    const task = await Task.create({ ownerId: user.get('id') });
    await Note.bulkCreate([
      { taskId: task.get('id'), text: 'match' },
      { taskId: task.get('id'), text: 'match' },
    ]);
    const options = {
      minifyAliases: true,
      include: {
        association: 'items',
        required: true,
        include: { association: 'items', where: { text: 'match' } },
      },
    };
    expect(await User.exists(options)).to.equal(true);
    await Note.destroy({ where: {} });
    expect(await User.exists(options)).to.equal(false);
    expect(await User.exists({ include: { ...options.include, required: false } })).to.equal(true);
    expect(
      await User.exists({
        include: { ...options.include, include: { ...options.include.include, paranoid: false } },
      }),
    ).to.equal(true);
  });

  it('merges a scoped include with a caller filter on the same association', async () => {
    const Team = sequelize.define('Team');
    const Member = sequelize.define('Member', { level: DataTypes.INTEGER });
    Team.hasMany(Member, { as: 'members', foreignKey: 'teamId' });
    Team.addScope('senior', { include: { association: 'members', where: { level: 2 } } });
    await sequelize.sync({ force: true });
    const team = await Team.create();
    await Member.create({ teamId: team.get('id'), level: 2 });

    const SeniorTeam = Team.withScope('senior');
    expect(await SeniorTeam.exists()).to.equal(true);
    expect(
      await SeniorTeam.exists({ include: { association: 'members', where: { level: 1 } } }),
    ).to.equal(false);
    expect(await SeniorTeam.exists({ where: { '$members.level$': 2 } })).to.equal(true);
  });

  it('supports replacements, binds and benchmark logging', async () => {
    const User = sequelize.define('User');
    await User.sync({ force: true });
    await User.create();
    const logging = sinon.spy();
    expect(
      await User.exists({
        where: sql.literal(':value = $expected'),
        replacements: { value: 17 },
        bind: { expected: 17 },
        logging,
        benchmark: true,
      }),
    ).to.equal(true);
    expect(logging).to.have.been.calledWithMatch(/WHERE EXISTS/, sinon.match.number);
  });

  if (sequelize.dialect.supports.transactions) {
    it('sees uncommitted changes in the given transaction and respects rollback', async () => {
      const User = sequelize.define('User');
      await User.sync({ force: true });
      const transaction = await sequelize.startUnmanagedTransaction();
      try {
        await User.create({}, { transaction });
        expect(await User.exists({ transaction })).to.equal(true);
      } finally {
        await transaction.rollback();
      }

      expect(await User.exists()).to.equal(false);
    });
  }
});
