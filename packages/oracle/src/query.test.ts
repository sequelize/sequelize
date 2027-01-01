import type { ModelStatic } from '@sequelize/core';
import {
  DatabaseError,
  DataTypes,
  ForeignKeyConstraintError,
  literal,
  QueryTypes,
  Sequelize,
  UniqueConstraintError,
  UnknownConstraintError,
} from '@sequelize/core';
import type { OracleConnection } from '@sequelize/oracle';
import { OracleDialect, OracleQuery } from '@sequelize/oracle';
import { expect } from 'chai';
import oracledb from 'oracledb';
import sinon from 'sinon';

describe('OracleQuery#formatError', () => {
  const sequelize = new Sequelize({ dialect: OracleDialect });

  const User = sequelize.define('User', {
    email: { type: DataTypes.STRING, unique: true },
    username: {
      type: DataTypes.STRING,
      unique: { name: 'username_unique', msg: 'This username is taken' },
    },
    country: { type: DataTypes.STRING, unique: 'country_phone' },
    phone: { type: DataTypes.STRING, unique: 'country_phone' },
  });

  function formatError(driverError: Error, model?: ModelStatic) {
    const query = new OracleQuery({}, sequelize, { model: model!, plain: false, raw: false });

    return query.formatError(driverError);
  }

  function formatUniqueError(constraint: string, model?: ModelStatic) {
    return formatError(
      new Error(`ORA-00001: unique constraint (SEQUELIZE.${constraint}) violated`),
      model,
    ) as UniqueConstraintError;
  }

  describe('unique constraints', () => {
    it('returns a UniqueConstraintError with the column of the constraint', () => {
      const driverError = new Error(
        'ORA-00001: unique constraint (SEQUELIZE.users_email_unique) violated',
      );
      const error = formatError(driverError, User) as UniqueConstraintError;

      expect(error).to.be.instanceOf(UniqueConstraintError);
      expect(error.cause).to.eq(driverError);
      expect(error.message).to.eq('Validation error');
      expect(error.errors).to.have.length(1);
      expect(error.errors[0]).to.include({
        message: 'email must be unique',
        type: 'unique violation',
        path: 'email',
        value: null,
      });
    });

    it('supports errors that also include the table, the columns and the existing row', () => {
      const error = formatError(
        new Error(
          'ORA-00001: unique constraint (SEQUELIZE.users_email_unique) violated on table SEQUELIZE.users columns (email)\nORA-03301: (ORA-00001 details) row with column values (email:zoe@example.com) already exists',
        ),
        User,
      ) as UniqueConstraintError;

      expect(error).to.be.instanceOf(UniqueConstraintError);
      expect(error.errors.map(item => item.path)).to.deep.eq(['email']);
    });

    it('returns an error for each column of a composite constraint', () => {
      const error = formatUniqueError('country_phone', User);

      expect(error.errors.map(item => item.path)).to.deep.eq(['country', 'phone']);
    });

    it('ignores the case of the constraint name', () => {
      const error = formatUniqueError('USERS_EMAIL_UNIQUE', User);

      expect(error.errors.map(item => item.path)).to.deep.eq(['email']);
    });

    it('uses the custom message of the constraint', () => {
      expect(formatUniqueError('username_unique', User).message).to.eq('This username is taken');
    });

    it('has no columns if the constraint is unknown or the query has no model', () => {
      for (const error of [
        formatUniqueError('other_unique', User),
        formatUniqueError('users_email_unique'),
      ]) {
        expect(error).to.be.instanceOf(UniqueConstraintError);
        expect(error.message).to.eq('Validation error');
        expect(error.errors).to.deep.eq([]);
      }
    });
  });

  it('returns a ForeignKeyConstraintError with the constraint name, without its schema', () => {
    for (const message of [
      'ORA-02291: integrity constraint (SEQUELIZE.tasks_user_id_fk) violated - parent key not found',
      'ORA-02292: integrity constraint (SEQUELIZE.tasks_user_id_fk) violated - child record found',
    ]) {
      const driverError = new Error(message);
      const error = formatError(driverError) as ForeignKeyConstraintError;

      expect(error).to.be.instanceOf(ForeignKeyConstraintError);
      expect(error.cause).to.eq(driverError);
      expect(error.index).to.eq('tasks_user_id_fk');
    }
  });

  it('returns an UnknownConstraintError with the message and cause of the driver error', () => {
    const driverError = new Error('ORA-02443: Cannot drop constraint  - nonexistent constraint');
    const error = formatError(driverError);

    expect(error).to.be.instanceOf(UnknownConstraintError);
    expect(error.message).to.eq(driverError.message);
    expect(error.cause).to.eq(driverError);
  });

  it('returns a DatabaseError for other errors', () => {
    const driverError = new Error('ORA-00942: table or view does not exist');
    const error = formatError(driverError);

    expect(error).to.have.property('constructor', DatabaseError);
    expect(error.message).to.eq(driverError.message);
    expect(error.cause).to.eq(driverError);
  });
});

describe('OracleQuery#run', () => {
  describe('grouping included rows', () => {
    const sequelize = new Sequelize({ dialect: OracleDialect });
    const Sensor = sequelize.define('Sensor', {
      id: { type: DataTypes.STRING, primaryKey: true },
    });
    const Reading = sequelize.define('Reading', {
      recordedAt: { type: DataTypes.DATE(3), primaryKey: true },
    });
    const readings = Sensor.hasMany(Reading, { as: 'readings' });
    const readings1 = Sensor.hasMany(Reading, { as: 'readings1' });

    function connectionWithRows(rows: Array<Record<string, unknown>>) {
      return {
        async execute() {
          return { rows };
        },
      } as unknown as OracleConnection;
    }

    it('retains distinct milliseconds and removes duplicate timestamps', async () => {
      const first = new Date('2023-03-07T00:00:00.111Z');
      const second = new Date('2023-03-07T00:00:00.222Z');
      const connection = connectionWithRows([
        { id: '1', 'readings.recordedAt': first },
        { id: '1', 'readings.recordedAt': second },
        { id: '1', 'readings.recordedAt': new Date(first) },
      ]);

      const [sensor] = await Sensor.findAll({ include: readings, connection });

      expect(sensor.get({ plain: true })).to.deep.equal({
        id: '1',
        readings: [{ recordedAt: first }, { recordedAt: second }],
      });
    });

    it('keeps date keys distinct when adjacent text contains a timestamp', async () => {
      const Sample = sequelize.define('Sample', {
        prefix: { type: DataTypes.STRING, primaryKey: true },
        recordedAt: { type: DataTypes.DATE(3), primaryKey: true },
        suffix: { type: DataTypes.STRING, primaryKey: true },
      });
      const samples = Sensor.hasMany(Sample, { as: 'samples' });
      const connection = connectionWithRows([
        {
          id: '1',
          'samples.prefix': 'a',
          'samples.recordedAt': new Date(0),
          'samples.suffix': '[1]b',
        },
        {
          id: '1',
          'samples.prefix': 'a[0]',
          'samples.recordedAt': new Date(1),
          'samples.suffix': 'b',
        },
      ]);

      const [sensor] = await Sensor.findAll({ include: samples, connection });

      expect(sensor.get('samples')).to.have.length(2);
    });

    it('keeps adjacent text key parts distinct under the same parent', async () => {
      const Tag = sequelize.define('Tag', {
        namespace: { type: DataTypes.STRING, primaryKey: true },
        name: { type: DataTypes.STRING, primaryKey: true },
      });
      const tags = Sensor.hasMany(Tag, { as: 'tags' });
      const connection = connectionWithRows([
        { id: '1', 'tags.namespace': 'ab', 'tags.name': 'c' },
        { id: '1', 'tags.namespace': 'a', 'tags.name': 'bc' },
      ]);

      const [sensor] = await Sensor.findAll({ include: tags, connection });

      expect(sensor.get('tags')).to.have.length(2);
    });

    it('separates a timestamp from digits in the include alias', async () => {
      const connection = connectionWithRows([
        { id: '1', 'readings.recordedAt': new Date(12), 'readings1.recordedAt': new Date(2) },
      ]);

      const [sensor] = await Sensor.findAll({ include: [readings, readings1], connection });

      expect(sensor.get({ plain: true })).to.deep.equal({
        id: '1',
        readings: [{ recordedAt: new Date(12) }],
        readings1: [{ recordedAt: new Date(2) }],
      });
    });

    it('keeps a text root key distinct from a parent and its included timestamp', async () => {
      const connection = connectionWithRows([
        { id: '1', 'readings.recordedAt': new Date(0) },
        { id: '1["readings",0]', 'readings.recordedAt': new Date(1) },
      ]);

      const sensors = await Sensor.findAll({ include: readings, connection });

      expect(sensors.map(sensor => sensor.get({ plain: true }))).to.deep.equal([
        { id: '1', readings: [{ recordedAt: new Date(0) }] },
        { id: '1["readings",0]', readings: [{ recordedAt: new Date(1) }] },
      ]);
    });
  });

  it('adds the SQL of the query to the error', async () => {
    const sequelize = new Sequelize({ dialect: OracleDialect });
    const driverError = new Error('ORA-02443: Cannot drop constraint  - nonexistent constraint');
    const connection = {
      async execute() {
        throw driverError;
      },
    } as any;
    const query = new OracleQuery(connection, sequelize, { plain: false, raw: false });

    const error = await query.run('ALTER TABLE "users" DROP CONSTRAINT "unknown";').then(
      () => null,
      (error_: unknown) => error_,
    );

    expect(error).to.be.instanceOf(UnknownConstraintError);
    expect(error).to.include({
      sql: 'ALTER TABLE "users" DROP CONSTRAINT "unknown"',
      cause: driverError,
    });
  });
});

describe('OracleQuery#formatResults', () => {
  it('sets the parsed values returned by an upsert on the instance', () => {
    const sequelize = new Sequelize({ dialect: OracleDialect });
    const Article = sequelize.define(
      'Article',
      {
        metadata: { type: DataTypes.JSON, columnName: 'meta_data' },
        published: DataTypes.BOOLEAN,
      },
      { timestamps: false },
    );
    const instance = Article.build({});
    const query = new OracleQuery({}, sequelize, {
      model: Article,
      instance,
      type: QueryTypes.UPSERT,
      outBindAttributes: { id: {}, meta_data: {}, published: {} },
      plain: false,
      raw: false,
    });

    query.sql = 'BEGIN … END;';

    const result = query.formatResults({ outBinds: [5, Buffer.from('{"tags":["a"]}'), '1', 0] });

    expect(result).to.deep.eq([instance, true]);
    expect(instance.get()).to.deep.eq({ id: 5, metadata: { tags: ['a'] }, published: true });
  });

  it('sets the values returned by an upsert if all of them are null', () => {
    const sequelize = new Sequelize({ dialect: OracleDialect });
    const Log = sequelize.define(
      'Log',
      { message: DataTypes.STRING },
      { timestamps: false, noPrimaryKey: true },
    );
    const instance = Log.build({ message: literal('NULL') });
    const query = new OracleQuery({}, sequelize, {
      model: Log,
      instance,
      type: QueryTypes.UPSERT,
      outBindAttributes: { message: {} },
      plain: false,
      raw: false,
    });

    query.sql = 'BEGIN … END;';

    expect(query.formatResults({ outBinds: [null, 0] })).to.deep.eq([instance, true]);
    expect(instance.get()).to.deep.eq({ message: null });
  });
});

describe('OracleQuery#run', () => {
  it('sends the names of showIndex to the driver as positional bind parameters', async () => {
    const sequelize = new Sequelize({ dialect: OracleDialect });
    const execute = sinon.stub().resolves({ rows: [] });

    await sequelize.queryInterface.showIndex(
      { tableName: 'myTable', schema: 'mySchema' },
      { connection: { execute, uuid: 'fake' } as any },
    );

    const [sql, parameters] = execute.getCall(0).args;
    expect(sql).to.include('WHERE i.table_name = :1 AND u.table_owner = :2 ');
    expect(parameters).to.deep.equal(['myTable', 'mySchema']);
  });

  it('sends the type of the driver with dates', async () => {
    const sequelize = new Sequelize({ dialect: OracleDialect, databaseVersion: '18.0.0' });
    const Event = sequelize.define(
      'Event',
      { id: { type: DataTypes.INTEGER, primaryKey: true }, at: DataTypes.DATE },
      { timestamps: false },
    );
    const at = new Date('2022-07-01T12:00:00Z');
    const execute = sinon.stub().resolves({ rowsAffected: 1, outBinds: [[1], [at]] });

    await Event.create({ id: 1, at }, { connection: { execute, uuid: 'fake' } as any });

    expect(execute.getCall(0).args[1]).to.deep.include({
      type: oracledb.DB_TYPE_TIMESTAMP_LTZ,
      val: at,
    });
  });

  it('sends the bind definitions of the driver with bulk inserts', async () => {
    const sequelize = new Sequelize({ dialect: OracleDialect, databaseVersion: '18.0.0' });
    const User = sequelize.define(
      'User',
      { name: DataTypes.STRING, counter: DataTypes.BIGINT },
      { timestamps: false },
    );
    const executeMany = sinon.stub().resolves({ outBinds: [[['1']], [['2']]] });

    await User.bulkCreate(
      [
        { name: 'a', counter: 1 },
        { name: 'b', counter: 2 },
      ],
      { connection: { executeMany, uuid: 'fake' } as any },
    );

    const { bindDefs, outFormat } = executeMany.getCall(0).args[2];
    expect(outFormat).to.equal(oracledb.OUT_FORMAT_OBJECT);
    expect(bindDefs).to.deep.equal([
      { dir: oracledb.BIND_IN, type: oracledb.DB_TYPE_VARCHAR, maxSize: 255 },
      { dir: oracledb.BIND_IN, type: oracledb.STRING, maxSize: 10_000_000 },
      { dir: oracledb.BIND_OUT, type: oracledb.DB_TYPE_NUMBER },
    ]);
  });
});
