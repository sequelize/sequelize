import { AbstractQuery, DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { match, stub } from 'sinon';
import { sequelize } from '../support.js';

describe('AbstractQuery', () => {
  describe('_groupJoinData', () => {
    it('should hash second nested set correctly, when has multiple primary keys and one is a Buffer', () => {
      const Team = sequelize.define('team', {
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
        name: {
          type: DataTypes.TEXT,
        },
      });

      const Player = sequelize.define('player', {
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const Agent = sequelize.define('agent', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)',
        },
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const TeamPlayer = Team.hasMany(Player, { foreignKey: 'teamId' });
      const TeamAgent = Team.hasMany(Agent, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          players: {
            model: Player,
            association: TeamPlayer,
          },
          agents: {
            model: Agent,
            association: TeamAgent,
          },
        },
      };

      const agentOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const agentTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          id: 'a',
          'players.id': '1-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z'),
          'agents.uuid': agentOneUuid,
          name: 'vansh',
          'agents.id': 'p',
          'agents.name': 'One',
        },
        {
          id: 'a',
          'players.id': '2-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z'),
          'agents.uuid': agentTwoUuid,
          name: 'joe',
          'agents.id': 'z',
          'agents.name': 'Two',
        },
      ];

      const result = AbstractQuery._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.equal(1);

      expect(result[0]).to.have.property('id').and.be.equal('a');
      expect(result[0]).to.have.property('name').and.be.ok;
      expect(result[0].agents).to.be.deep.equal([
        {
          id: 'p',
          uuid: agentOneUuid,
          name: 'One',
        },
        {
          id: 'z',
          uuid: agentTwoUuid,
          name: 'Two',
        },
      ]);
    });

    it('should hash second nested set correctly, when primary is a Buffer', () => {
      const Team = sequelize.define('team', {
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const Player = sequelize.define('player', {
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const Agent = sequelize.define('agent', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)',
        },
      });

      const TeamPlayer = Team.hasMany(Player, { foreignKey: 'teamId' });
      const TeamAgent = Team.hasMany(Agent, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          players: {
            model: Player,
            association: TeamPlayer,
          },
          agents: {
            model: Agent,
            association: TeamAgent,
          },
        },
      };

      const agentOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const agentTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          id: 'a',
          'players.id': '1-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z'),
          'agents.uuid': agentOneUuid,
          'agents.name': 'One',
        },
        {
          id: 'a',
          'players.id': '2-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z'),
          'agents.uuid': agentTwoUuid,
          'agents.name': 'Two',
        },
      ];

      const result = AbstractQuery._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.equal(1);

      expect(result[0]).to.have.property('id').and.be.equal('a');
      expect(result[0].agents).to.be.deep.equal([
        {
          uuid: agentOneUuid,
          name: 'One',
        },
        {
          uuid: agentTwoUuid,
          name: 'Two',
        },
      ]);
    });

    it('should hash parents correctly, when has multiple primary keys and one is a Buffer', () => {
      const Team = sequelize.define('team', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)',
        },
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const Player = sequelize.define('player', {
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const association = Team.hasMany(Player, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          players: {
            model: Player,
            association,
          },
        },
      };

      const teamOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const teamTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          uuid: teamOneUuid,
          id: 'x',
          'players.id': '1-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z'),
        },
        {
          uuid: teamTwoUuid,
          id: 'y',
          'players.id': '2-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z'),
        },
        {
          uuid: teamOneUuid,
          id: 'x',
          'players.id': '1-2',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-24T11:16:44.000Z'),
        },
      ];

      const result = AbstractQuery._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.equal(2);

      expect(result[0]).to.have.property('uuid').and.be.equal(teamOneUuid);
      expect(result[0].players).to.be.deep.equal([
        {
          id: '1-1',
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-03-06T15:47:30.000Z'),
        },
        {
          id: '1-2',
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-08-24T11:16:44.000Z'),
        },
      ]);

      expect(result[1]).to.have.property('uuid').and.be.equal(teamTwoUuid);
      expect(result[1].players).to.be.deep.equal([
        {
          id: '2-1',
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-08-22T11:16:44.000Z'),
        },
      ]);
    });

    it('should hash parents correctly, when primary key is a Buffer', () => {
      const Team = sequelize.define('team', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)',
        },
      });

      const Player = sequelize.define('player', {
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const association = Team.hasMany(Player, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          players: {
            model: Player,
            association,
          },
        },
      };

      const teamOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const teamTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          uuid: teamOneUuid,
          'players.id': '1-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z'),
        },
        {
          uuid: teamTwoUuid,
          'players.id': '2-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z'),
        },
        {
          uuid: teamOneUuid,
          'players.id': '1-2',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-24T11:16:44.000Z'),
        },
      ];

      const result = AbstractQuery._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.equal(2);

      expect(result[0]).to.have.property('uuid').and.be.equal(teamOneUuid);
      expect(result[0].players).to.be.deep.equal([
        {
          id: '1-1',
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-03-06T15:47:30.000Z'),
        },
        {
          id: '1-2',
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-08-24T11:16:44.000Z'),
        },
      ]);

      expect(result[1]).to.have.property('uuid').and.be.equal(teamTwoUuid);
      expect(result[1].players).to.be.deep.equal([
        {
          id: '2-1',
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-08-22T11:16:44.000Z'),
        },
      ]);
    });

    it('should hash nested correctly, when primary key is a Buffer', () => {
      const Team = sequelize.define('team', {
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const Player = sequelize.define('player', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)',
        },
      });

      const association = Team.hasMany(Player, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          players: {
            model: Player,
            association,
          },
        },
      };

      const playerOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const playerTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          id: '1',
          'players.uuid': playerOneUuid,
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z'),
        },
        {
          id: '1',
          'players.uuid': playerTwoUuid,
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z'),
        },
      ];

      const result = AbstractQuery._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.equal(1);

      expect(result[0]).to.have.property('id').and.be.equal('1');
      expect(result[0].players).to.be.deep.equal([
        {
          uuid: playerOneUuid,
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-03-06T15:47:30.000Z'),
        },
        {
          uuid: playerTwoUuid,
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-08-22T11:16:44.000Z'),
        },
      ]);
    });

    it('should hash nested correctly, when has multiple primary keys and one is a Buffer', () => {
      const Team = sequelize.define('team', {
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const Player = sequelize.define('player', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)',
        },
        id: {
          primaryKey: true,
          type: DataTypes.STRING(1),
        },
      });

      const association = Team.hasMany(Player, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          players: {
            model: Player,
            association,
          },
        },
      };

      const playerOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const playerTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          id: '1',
          'players.uuid': playerOneUuid,
          'players.id': 'x',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z'),
        },
        {
          id: '1',
          'players.uuid': playerTwoUuid,
          'players.id': 'y',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z'),
        },
      ];

      const result = AbstractQuery._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.equal(1);

      expect(result[0]).to.have.property('id').and.be.equal('1');
      expect(result[0].players).to.be.deep.equal([
        {
          uuid: playerOneUuid,
          id: 'x',
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-03-06T15:47:30.000Z'),
        },
        {
          uuid: playerTwoUuid,
          id: 'y',
          created: new Date('2017-03-06T15:47:30.000Z'),
          lastModified: new Date('2017-08-22T11:16:44.000Z'),
        },
      ]);
    });
  });

  describe('_groupJoinData with string and composite primary keys', () => {
    it('keeps a parent whose primary key looks like the hash of a child', () => {
      const Parent = sequelize.define('Parent', {
        id: { type: DataTypes.STRING, primaryKey: true },
      });
      const Child = sequelize.define('Child', {});
      const association = Parent.hasMany(Child, { as: 'items' });

      expect(
        AbstractQuery._groupJoinData(
          [
            { id: 'a', 'items.id': 5 },
            { id: 'aitems1:5', 'items.id': 6 },
          ],
          { model: Parent, includeMap: { items: { model: Child, association } } },
          { checkExisting: true },
        ),
      ).to.deep.equal([
        { id: 'a', items: [{ id: 5 }] },
        { id: 'aitems1:5', items: [{ id: 6 }] },
      ]);
    });

    it('does not mix up parents whose composite primary keys are the same when joined', () => {
      const Parent = sequelize.define('Parent', {
        a: { type: DataTypes.INTEGER, primaryKey: true },
        b: { type: DataTypes.INTEGER, primaryKey: true },
      });
      const Child = sequelize.define('Child', {});
      const association: any = { isMultiAssociation: true };

      expect(
        AbstractQuery._groupJoinData(
          [
            { a: 1, b: 23, 'items.id': 5 },
            { a: 12, b: 3, 'items.id': 6 },
          ],
          { model: Parent, includeMap: { items: { model: Child, association } } },
          { checkExisting: true },
        ),
      ).to.deep.equal([
        { a: 1, b: 23, items: [{ id: 5 }] },
        { a: 12, b: 3, items: [{ id: 6 }] },
      ]);
    });
  });

  describe('_groupJoinData with sibling includes', () => {
    it('does not mix up includes whose names and primary keys are the same when joined', () => {
      const Parent = sequelize.define('Parent', {});
      const Item = sequelize.define('Item', {
        id: { type: DataTypes.STRING, primaryKey: true },
      });
      const Pair = sequelize.define('Pair', {
        a: { type: DataTypes.STRING, primaryKey: true },
        b: { type: DataTypes.STRING, primaryKey: true },
      });
      const association: any = { isMultiAssociation: true };

      expect(
        AbstractQuery._groupJoinData(
          [{ id: 1, 'items.id': 'a8:bcdefghi', 'items1.a': 'a', 'items1.b': 'bcdefghi' }],
          {
            model: Parent,
            includeMap: {
              items: { model: Item, association },
              items1: { model: Pair, association },
            },
          },
          { checkExisting: true },
        ),
      ).to.deep.equal([
        { id: 1, items: [{ id: 'a8:bcdefghi' }], items1: [{ a: 'a', b: 'bcdefghi' }] },
      ]);
    });
  });

  describe('_groupJoinData with a BelongsToMany include', () => {
    function group(through: any, joinedRows: any[]) {
      const User = sequelize.define('User', {});
      const Item = sequelize.define('Item', {});
      const Ownership = sequelize.define('Ownership', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        note: DataTypes.STRING,
      });
      const association = User.belongsToMany(Item, {
        as: 'items',
        through: { model: Ownership, ...through },
      });

      return AbstractQuery._groupJoinData(
        joinedRows,
        {
          model: User,
          includeMap: {
            items: {
              model: Item,
              association,
              through: { as: 'Ownership' },
              includeMap: {
                Ownership: { model: Ownership, association: { isSingleAssociation: true } as any },
              },
            },
          },
        },
        { checkExisting: true },
      );
    }

    const rows = [
      { id: 1, 'items.id': 5, 'items.Ownership.id': 1, 'items.Ownership.note': 'green' },
      { id: 1, 'items.id': 5, 'items.Ownership.id': 2, 'items.Ownership.note': 'blue' },
      { id: 1, 'items.id': 5, 'items.Ownership.id': 2, 'items.Ownership.note': 'blue' },
    ];

    it('keeps one item per through row if the pair is not unique', () => {
      expect(group({ unique: false }, rows)).to.deep.equal([
        {
          id: 1,
          items: [
            { id: 5, Ownership: { id: 1, note: 'green' } },
            { id: 5, Ownership: { id: 2, note: 'blue' } },
          ],
        },
      ]);
    });

    it('does not mix up items and through rows whose ids are the same when joined', () => {
      expect(
        group({ unique: false }, [
          { id: 1, 'items.id': 1, 'items.Ownership.id': 23, 'items.Ownership.note': 'green' },
          { id: 1, 'items.id': 12, 'items.Ownership.id': 3, 'items.Ownership.note': 'blue' },
        ]),
      ).to.deep.equal([
        {
          id: 1,
          items: [
            { id: 1, Ownership: { id: 23, note: 'green' } },
            { id: 12, Ownership: { id: 3, note: 'blue' } },
          ],
        },
      ]);
    });

    it('keeps one item per pair if the pair is unique', () => {
      expect(group({}, rows)).to.deep.equal([
        { id: 1, items: [{ id: 5, Ownership: { id: 2, note: 'blue' } }] },
      ]);
    });

    it('keeps one item per pair if the primary key of the through model is not selected', () => {
      expect(
        group({ unique: false }, [
          { id: 1, 'items.id': 5 },
          { id: 1, 'items.id': 5 },
        ]),
      ).to.deep.equal([{ id: 1, items: [{ id: 5 }] }]);
    });
  });

  describe('handleSelectQuery', () => {
    it('restores minified aliases in raw results', () => {
      const query: any = new AbstractQuery({}, sequelize, {
        plain: false,
        aliasesMapping: new Map([
          ['_0', 'tasks.id'],
          ['_1', 'tasks.title'],
        ]),
        raw: true,
      });

      expect(query.handleSelectQuery([{ _0: 1, _1: 'task', untouched: true }])).to.deep.equal([
        { 'tasks.id': 1, 'tasks.title': 'task', untouched: true },
      ]);
    });

    it('restores magic property names without changing the row prototype', () => {
      const value = { injected: true };
      const query: any = new AbstractQuery({}, sequelize, {
        plain: false,
        aliasesMapping: new Map([['_0', '__proto__']]),
        raw: true,
      });

      const [row] = query.handleSelectQuery([{ _0: value }]);

      expect(Object.getPrototypeOf(row)).to.equal(Object.prototype);
      expect(Object.hasOwn(row, '__proto__')).to.be.true;
      expect(Object.getOwnPropertyDescriptor(row, '__proto__')?.value).to.equal(value);
    });

    it('restores minified aliases before grouping joined results', () => {
      const User = sequelize.define('AliasMappingUser', {}, { timestamps: false });
      const Task = sequelize.define(
        'AliasMappingTask',
        { title: DataTypes.STRING },
        { timestamps: false },
      );
      const tasks = User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });
      const include = { association: tasks, as: 'tasks', model: Task };
      const query: any = new AbstractQuery({}, sequelize, {
        plain: false,
        aliasesMapping: new Map([
          ['_0', 'tasks.id'],
          ['_1', 'tasks.title'],
        ]),
        hasJoin: true,
        hasMultiAssociation: true,
        include: [include],
        includeMap: { tasks: include },
        includeNames: ['tasks'],
        model: User,
        raw: false,
      });

      const [user] = query.handleSelectQuery([{ id: 1, _0: 2, _1: 'task' }]);

      expect(user.tasks).to.have.length(1);
      expect(user.tasks[0].get({ plain: true })).to.include({ id: 2, title: 'task' });
    });
  });

  describe('_logQuery', () => {
    beforeEach(function () {
      this.cls = class MyQuery extends AbstractQuery {};
      this.sequelizeStub = {
        log: stub(),
        options: {},
      };
      this.connectionStub = {
        uuid: 'test',
      };
    });

    it('logs before and after', function () {
      const debugStub = stub();
      const qry = new this.cls(this.connectionStub, this.sequelizeStub, {});
      const complete = qry._logQuery('SELECT 1', debugStub);
      complete();
      expect(this.sequelizeStub.log).to.have.been.calledOnce;
      expect(this.sequelizeStub.log).to.have.been.calledWithMatch('Executing (test): SELECT 1');

      expect(debugStub).to.have.been.calledWith('Executing (test): SELECT 1');
      expect(debugStub).to.have.been.calledWith('Executed (test): SELECT 1');
    });

    it('logs before and after with benchmark', function () {
      const debugStub = stub();
      const qry = new this.cls(this.connectionStub, this.sequelizeStub, { benchmark: true });
      const complete = qry._logQuery('SELECT 1', debugStub);
      complete();
      expect(this.sequelizeStub.log).to.have.been.calledOnce;
      expect(this.sequelizeStub.log).to.have.been.calledWithMatch(
        'Executed (test): SELECT 1',
        match.number,
        { benchmark: true },
      );

      expect(debugStub).to.have.been.calledWith('Executing (test): SELECT 1');
      expect(debugStub).to.have.been.calledWith('Executed (test): SELECT 1');
    });

    it('supports logging bigints', function () {
      // this test was added because while most of the time `bigint`s are stringified,
      // they're not always. For instance, if the PK is a bigint, calling .save()
      // will pass the PK as a bigint instead of a string as a parameter.
      // This is fine, as bigints should be supported natively,
      // but AbstractQuery#_logQuery used JSON.stringify on parameters,
      // which does not support serializing bigints (https://github.com/tc39/proposal-bigint/issues/24)
      // This test was added to ensure bigints don't cause a crash
      // when `logQueryParameters` is true.

      const sequelizeStub = {
        ...this.sequelizeStub,
        options: {
          ...this.sequelizeStub.options,
          logQueryParameters: true,
        },
      };

      const debugStub = stub();
      const qry = new this.cls(this.connectionStub, sequelizeStub, {});
      const complete = qry._logQuery('SELECT 1', debugStub, [1n]);

      complete();

      expect(debugStub).to.have.been.calledWith(
        'Executing (test): SELECT 1; with parameters [ 1n ]',
      );
      expect(debugStub).to.have.been.calledWith(
        'Executed (test): SELECT 1; with parameters [ 1n ]',
      );
    });
  });

  describe('logWarnings', () => {
    it('logs the warnings the dialect reports, skipping rows it cannot iterate', async () => {
      const query: any = new AbstractQuery({}, sequelize, {
        plain: false,
        raw: false,
      });
      stub(query, 'run').resolves([[{ Message: 'first' }], undefined, {}, [{ Message: 'second' }]]);
      const logStub = stub(sequelize, 'log');

      try {
        const results = await query.logWarnings('dummy-results');

        expect(results).to.equal('dummy-results');
        expect(logStub).to.have.been.calledOnce;
        expect(logStub.firstCall.args[0]).to.equal(
          `${sequelize.dialect.name} warnings (default): first; second`,
        );
      } finally {
        logStub.restore();
      }
    });
  });
});
