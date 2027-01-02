'use strict';

const path = require('path');
const Query = require('sequelize/lib/dialects/abstract/query');
const Support = require(path.join(__dirname, './../../support'));
const chai = require('chai');
const { stub, match } = require('sinon');
const current = Support.sequelize;
const expect = chai.expect;

describe('[ABSTRACT]', () => {
  describe('_groupJoinData', () => {

    it('should hash second nested set correctly, when has multiple primary keys and one is a Buffer', () => {
      const Team = current.define('team', {
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        },
        name: {
          type: current.Sequelize.TEXT
        }
      });

      const Player = current.define('player', {
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      const Agent = current.define('agent', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)'
        },
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      Team.Player = Team.hasMany(Player, { foreignKey: 'teamId' });
      Team.Agent = Team.hasMany(Agent, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          'players': {
            model: Player,
            association: Team.Player
          },
          'agents': {
            model: Agent,
            association: Team.Agent
          }
        }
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
          'agents.name': 'One'
        },
        {
          id: 'a',
          'players.id': '2-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z'),
          'agents.uuid': agentTwoUuid,
          name: 'joe',
          'agents.id': 'z',
          'agents.name': 'Two'
        }
      ];

      const result = Query._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.be.equal(1);

      expect(result[0]).to.have.property('id').and.be.equal('a');
      expect(result[0]).to.have.property('name').and.be.ok;
      expect(result[0].agents).to.be.deep.equal([
        {
          id: 'p',
          uuid: agentOneUuid,
          name: 'One'
        },
        {
          id: 'z',
          uuid: agentTwoUuid,
          name: 'Two'
        }
      ]);
    });

    it('should hash second nested set correctly, when primary is a Buffer', () => {
      const Team = current.define('team', {
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      const Player = current.define('player', {
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      const Agent = current.define('agent', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)'
        }
      });

      Team.Player = Team.hasMany(Player, { foreignKey: 'teamId' });
      Team.Agent = Team.hasMany(Agent, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          'players': {
            model: Player,
            association: Team.Player
          },
          'agents': {
            model: Agent,
            association: Team.Agent
          }
        }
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
          'agents.name': 'One'
        },
        {
          id: 'a',
          'players.id': '2-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z'),
          'agents.uuid': agentTwoUuid,
          'agents.name': 'Two'
        }
      ];

      const result = Query._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.be.equal(1);

      expect(result[0]).to.have.property('id').and.be.equal('a');
      expect(result[0].agents).to.be.deep.equal([
        {
          uuid: agentOneUuid,
          name: 'One'
        },
        {
          uuid: agentTwoUuid,
          name: 'Two'
        }
      ]);
    });

    it('keeps rows apart when the values of their composite keys concatenate to the same string', () => {
      const Room = current.define('room', {
        floor: { primaryKey: true, type: current.Sequelize.INTEGER },
        number: { primaryKey: true, type: current.Sequelize.INTEGER }
      });
      const Seat = current.define('seat', { id: { primaryKey: true, type: current.Sequelize.INTEGER } });
      const Building = current.define('building', { id: { primaryKey: true, type: current.Sequelize.INTEGER } });
      const seats = Room.hasMany(Seat, { as: 'seats', foreignKey: 'roomNumber', sourceKey: 'number', constraints: false });
      const rooms = Building.hasMany(Room, { as: 'rooms', foreignKey: 'buildingId' });

      expect(Query._groupJoinData([
        { floor: 1, number: 11, 'seats.id': 1 },
        { floor: 1, number: 11, 'seats.id': 2 },
        { floor: 11, number: 1, 'seats.id': 3 }
      ], { model: Room, includeMap: { seats: { model: Seat, association: seats } } }, { checkExisting: true })).to.deep.equal([
        { floor: 1, number: 11, seats: [{ id: 1 }, { id: 2 }] },
        { floor: 11, number: 1, seats: [{ id: 3 }] }
      ]);

      expect(Query._groupJoinData([
        { id: 1, 'rooms.floor': 1, 'rooms.number': 11 },
        { id: 1, 'rooms.floor': 11, 'rooms.number': 1 }
      ], { model: Building, includeMap: { rooms: { model: Room, association: rooms } } }, { checkExisting: true })).to.deep.equal([
        { id: 1, rooms: [{ floor: 1, number: 11 }, { floor: 11, number: 1 }] }
      ]);
    });

    it('keeps a row apart from an included row when its key contains the name of the association', () => {
      const User = current.define('user', { id: { primaryKey: true, type: current.Sequelize.STRING } });
      const Post = current.define('post', { id: { primaryKey: true, type: current.Sequelize.INTEGER } });
      const association = User.hasMany(Post, { as: 'posts', foreignKey: 'userId' });

      for (const id of ['bobposts1', 'bobposts1:1', '3:bobposts1:1']) {
        expect(Query._groupJoinData([
          { id: 'bob', 'posts.id': 1 },
          { id, 'posts.id': 2 }
        ], { model: User, includeMap: { posts: { model: Post, association } } }, { checkExisting: true })).to.deep.equal([
          { id: 'bob', posts: [{ id: 1 }] },
          { id, posts: [{ id: 2 }] }
        ]);
      }
    });

    it('keeps rows apart when their keys are dates in the same second', () => {
      const Event = current.define('event', { at: { primaryKey: true, type: current.Sequelize.DATE(3) } });
      const Guest = current.define('guest', { id: { primaryKey: true, type: current.Sequelize.INTEGER } });
      const association = Event.hasMany(Guest, { as: 'guests', foreignKey: 'eventAt' });
      const [first, second] = [new Date('2020-01-01T00:00:00.100Z'), new Date('2020-01-01T00:00:00.900Z')];

      expect(Query._groupJoinData([
        { at: first, 'guests.id': 1 },
        { at: second, 'guests.id': 2 }
      ], { model: Event, includeMap: { guests: { model: Guest, association } } }, { checkExisting: true })).to.deep.equal([
        { at: first, guests: [{ id: 1 }] },
        { at: second, guests: [{ id: 2 }] }
      ]);
    });

    it('uses a unique key if the model has no primary key', () => {
      const Team = current.define('team', { code: { type: current.Sequelize.STRING, unique: true, field: 'team_code' } });
      Team.removeAttribute('id');
      const Player = current.define('player', { id: { primaryKey: true, type: current.Sequelize.INTEGER } });
      const association = Team.hasMany(Player, { as: 'players', foreignKey: 'teamCode', sourceKey: 'code', constraints: false });

      expect(Query._groupJoinData([
        { code: 'a', 'players.id': 1 },
        { code: 'a', 'players.id': 2 },
        { code: 'b', 'players.id': 3 }
      ], { model: Team, includeMap: { players: { model: Player, association } } }, { checkExisting: true })).to.deep.equal([
        { code: 'a', players: [{ id: 1 }, { id: 2 }] },
        { code: 'b', players: [{ id: 3 }] }
      ]);
    });

    it('keeps the rows of two associations apart when one name starts with the other', () => {
      const User = current.define('user', { id: { primaryKey: true, type: current.Sequelize.INTEGER } });
      const Address = current.define('address', { id: { primaryKey: true, type: current.Sequelize.STRING } });
      const Place = current.define('place', {
        x: { primaryKey: true, type: current.Sequelize.STRING },
        y: { primaryKey: true, type: current.Sequelize.STRING }
      });
      const address = User.hasOne(Address, { as: 'address', foreignKey: 'userId' });
      const address1 = User.hasOne(Place, { as: 'address1', foreignKey: 'userId' });

      expect(Query._groupJoinData([
        { id: 1, 'address.id': 'x8:yyyyyyyy', 'address1.x': 'x', 'address1.y': 'yyyyyyyy' }
      ], {
        model: User,
        includeMap: { address: { model: Address, association: address }, address1: { model: Place, association: address1 } }
      }, { checkExisting: true })).to.deep.equal([
        { id: 1, address: { id: 'x8:yyyyyyyy' }, address1: { x: 'x', y: 'yyyyyyyy' } }
      ]);
    });

    it('should hash parents correctly, when has multiple primary keys and one is a Buffer', () => {
      const Team = current.define('team', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)'
        },
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      const Player = current.define('player', {
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      const association = Team.hasMany(Player, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          'players': {
            model: Player,
            association
          }
        }
      };

      const teamOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const teamTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          uuid: teamOneUuid,
          id: 'x',
          'players.id': '1-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z')
        },
        {
          uuid: teamTwoUuid,
          id: 'y',
          'players.id': '2-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z')
        },
        {
          uuid: teamOneUuid,
          id: 'x',
          'players.id': '1-2',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-24T11:16:44.000Z')
        }
      ];

      const result = Query._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.be.equal(2);

      expect(result[0]).to.have.property('uuid').and.be.equal(teamOneUuid);
      expect(result[0].players).to.be.deep.equal([
        {
          'id': '1-1',
          'created': new Date('2017-03-06T15:47:30.000Z'),
          'lastModified': new Date('2017-03-06T15:47:30.000Z')
        },
        {
          'id': '1-2',
          'created': new Date('2017-03-06T15:47:30.000Z'),
          'lastModified': new Date('2017-08-24T11:16:44.000Z')
        }
      ]);

      expect(result[1]).to.have.property('uuid').and.be.equal(teamTwoUuid);
      expect(result[1].players).to.be.deep.equal([{
        'id': '2-1',
        'created': new Date('2017-03-06T15:47:30.000Z'),
        'lastModified': new Date('2017-08-22T11:16:44.000Z')
      }]);
    });

    it('should hash parents correctly, when primary key is a Buffer', () => {
      const Team = current.define('team', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)'
        }
      });

      const Player = current.define('player', {
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      const association = Team.hasMany(Player, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          'players': {
            model: Player,
            association
          }
        }
      };

      const teamOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const teamTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          uuid: teamOneUuid,
          'players.id': '1-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z')
        },
        {
          uuid: teamTwoUuid,
          'players.id': '2-1',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z')
        },
        {
          uuid: teamOneUuid,
          'players.id': '1-2',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-24T11:16:44.000Z')
        }
      ];

      const result = Query._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.be.equal(2);

      expect(result[0]).to.have.property('uuid').and.be.equal(teamOneUuid);
      expect(result[0].players).to.be.deep.equal([
        {
          'id': '1-1',
          'created': new Date('2017-03-06T15:47:30.000Z'),
          'lastModified': new Date('2017-03-06T15:47:30.000Z')
        },
        {
          'id': '1-2',
          'created': new Date('2017-03-06T15:47:30.000Z'),
          'lastModified': new Date('2017-08-24T11:16:44.000Z')
        }
      ]);

      expect(result[1]).to.have.property('uuid').and.be.equal(teamTwoUuid);
      expect(result[1].players).to.be.deep.equal([{
        'id': '2-1',
        'created': new Date('2017-03-06T15:47:30.000Z'),
        'lastModified': new Date('2017-08-22T11:16:44.000Z')
      }]);
    });

    it('should hash nested correctly, when primary key is a Buffer', () => {
      const Team = current.define('team', {
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      const Player = current.define('player', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)'
        }
      });

      const association = Team.hasMany(Player, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          'players': {
            model: Player,
            association
          }
        }
      };

      const playerOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const playerTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          id: '1',
          'players.uuid': playerOneUuid,
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z')
        },
        {
          id: '1',
          'players.uuid': playerTwoUuid,
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z')
        }
      ];

      const result = Query._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.be.equal(1);

      expect(result[0]).to.have.property('id').and.be.equal('1');
      expect(result[0].players).to.be.deep.equal([
        {
          'uuid': playerOneUuid,
          'created': new Date('2017-03-06T15:47:30.000Z'),
          'lastModified': new Date('2017-03-06T15:47:30.000Z')
        },
        {
          'uuid': playerTwoUuid,
          'created': new Date('2017-03-06T15:47:30.000Z'),
          'lastModified': new Date('2017-08-22T11:16:44.000Z')
        }
      ]);
    });

    it('should hash nested correctly, when has multiple primary keys and one is a Buffer', () => {
      const Team = current.define('team', {
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      const Player = current.define('player', {
        uuid: {
          primaryKey: true,
          type: 'BINARY(16)'
        },
        id: {
          primaryKey: true,
          type: current.Sequelize.STRING(1)
        }
      });

      const association = Team.hasMany(Player, { foreignKey: 'teamId' });

      const includeOptions = {
        model: Team,
        includeMap: {
          'players': {
            model: Player,
            association
          }
        }
      };

      const playerOneUuid = Buffer.from('966ea4c3028c11e7bc99a99d4c0d78cf', 'hex');
      const playerTwoUuid = Buffer.from('966ecbd0028c11e7bc99a99d4c0d78cf', 'hex');

      const data = [
        {
          id: '1',
          'players.uuid': playerOneUuid,
          'players.id': 'x',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-03-06T15:47:30.000Z')
        },
        {
          id: '1',
          'players.uuid': playerTwoUuid,
          'players.id': 'y',
          'players.created': new Date('2017-03-06T15:47:30.000Z'),
          'players.lastModified': new Date('2017-08-22T11:16:44.000Z')
        }
      ];

      const result = Query._groupJoinData(data, includeOptions, { checkExisting: true });

      expect(result.length).to.be.equal(1);

      expect(result[0]).to.have.property('id').and.be.equal('1');
      expect(result[0].players).to.be.deep.equal([
        {
          'uuid': playerOneUuid,
          'id': 'x',
          'created': new Date('2017-03-06T15:47:30.000Z'),
          'lastModified': new Date('2017-03-06T15:47:30.000Z')
        },
        {
          'uuid': playerTwoUuid,
          'id': 'y',
          'created': new Date('2017-03-06T15:47:30.000Z'),
          'lastModified': new Date('2017-08-22T11:16:44.000Z')
        }
      ]);
    });
  });

  describe('_logQuery', () => {
    beforeEach(function() {
      this.cls = class MyQuery extends Query { };
      this.sequelizeStub = {
        log: stub(),
        options: {}
      };
      this.connectionStub = {
        uuid: 'test'
      };
    });

    it('logs before and after', function() {
      const debugStub = stub();
      const qry = new this.cls(this.connectionStub, this.sequelizeStub, {});
      const complete = qry._logQuery('SELECT 1', debugStub);
      complete();
      expect(this.sequelizeStub.log).to.have.been.calledOnce;
      expect(this.sequelizeStub.log).to.have.been.calledWithMatch('Executing (test): SELECT 1');

      expect(debugStub).to.have.been.calledWith('Executing (test): SELECT 1');
      expect(debugStub).to.have.been.calledWith('Executed (test): SELECT 1');
    });

    it('logs before and after with benchmark', function() {
      const debugStub = stub();
      const qry = new this.cls(this.connectionStub, this.sequelizeStub, { benchmark: true });
      const complete = qry._logQuery('SELECT 1', debugStub);
      complete();
      expect(this.sequelizeStub.log).to.have.been.calledOnce;
      expect(this.sequelizeStub.log).to.have.been.calledWithMatch('Executed (test): SELECT 1', match.number, { benchmark: true });

      expect(debugStub).to.have.been.calledWith('Executing (test): SELECT 1');
      expect(debugStub).to.have.been.calledWith('Executed (test): SELECT 1');
    });

    it('supports logging bigints', function() {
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
          logQueryParameters: true
        }
      };

      const debugStub = stub();
      const qry = new this.cls(this.connectionStub, sequelizeStub, {});
      const complete = qry._logQuery('SELECT 1', debugStub, [1n]);

      complete();

      expect(debugStub).to.have.been.calledWith('Executing (test): SELECT 1; "1"');
      expect(debugStub).to.have.been.calledWith('Executed (test): SELECT 1; "1"');
    });
  });
});
