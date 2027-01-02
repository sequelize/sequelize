import type { DataType, Model, Sequelize } from '@sequelize/core';
import { ConnectionError, DataTypes, QueryTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import {
  createSequelizeInstance,
  createSingleTestSequelizeInstance,
  getTestDialect,
  sequelize,
  useProcessTimezone,
} from './support.js';

const dialectName = getTestDialect();
const dialect = sequelize.dialect;
const queryGenerator = sequelize.queryGenerator;

interface EventAttributes {
  at: Date;
}

interface EventModel extends Model<EventAttributes>, EventAttributes {}

describe('Timezone', () => {
  if (!dialect.supports.globalTimeZoneConfig) {
    return;
  }

  before(function () {
    this.sequelizeWithTimezone = createSequelizeInstance({
      timezone: '+07:00',
    });
    this.sequelizeWithNamedTimezone = createSequelizeInstance({
      timezone: 'America/New_York',
    });
  });

  after(async function () {
    await this.sequelizeWithTimezone.close();
    await this.sequelizeWithNamedTimezone.close();
  });

  it('returns the same value for current timestamp', async function () {
    const startQueryTime = Date.now();

    const now = dialectName === 'mssql' ? 'GETDATE()' : 'now()';
    const query = `SELECT ${now} as ${queryGenerator.quoteIdentifier('now')}`;

    const [now1, now2, now3] = await Promise.all([
      this.sequelize.query(query, { type: this.sequelize.QueryTypes.SELECT }),
      this.sequelizeWithTimezone.query(query, { type: this.sequelize.QueryTypes.SELECT }),
      this.sequelizeWithNamedTimezone.query(query, { type: this.sequelize.QueryTypes.SELECT }),
    ]);

    const elapsedQueryTime = Date.now() - startQueryTime + 1001;
    expect(new Date(now1[0].now).getTime()).to.be.closeTo(
      new Date(now2[0].now).getTime(),
      elapsedQueryTime,
    );
    expect(new Date(now1[0].now).getTime()).to.be.closeTo(
      new Date(now3[0].now).getTime(),
      elapsedQueryTime,
    );
  });

  if (['mysql', 'mariadb'].includes(dialectName)) {
    it('handles existing timestamps', async function () {
      const NormalUser = this.sequelize.define('user', {});
      const TimezonedUser = this.sequelizeWithTimezone.define('user', {});

      await this.sequelize.sync({ force: true });
      const normalUser = await NormalUser.create({});
      this.normalUser = normalUser;
      const timezonedUser = await TimezonedUser.findByPk(normalUser.id);
      // Expect 7 hours difference, in milliseconds.
      // This difference is expected since two instances, configured for each their timezone is trying to read the same timestamp
      // this test does not apply to PG, since it stores the timezone along with the timestamp.
      expect(this.normalUser.createdAt.getTime() - timezonedUser.createdAt.getTime()).to.be.closeTo(
        60 * 60 * 7 * 1000,
        1000,
      );
    });

    it('does not change the session time zone if keepDefaultTimezone is true', async () => {
      const customSequelize = createSingleTestSequelizeInstance({
        timezone: 'Europe/Amsterdam',
        keepDefaultTimezone: true,
      });

      const [result] = await customSequelize.query<{ session: string; global: string }>(
        'SELECT @@session.time_zone AS session, @@global.time_zone AS global',
        { type: QueryTypes.SELECT },
      );

      expect(result.session).to.equal(result.global);
    });

    it('reads back TIMESTAMP values if keepDefaultTimezone is true', async () => {
      const customSequelize = createSingleTestSequelizeInstance({
        timezone: 'Asia/Tokyo',
        keepDefaultTimezone: true,
      });
      const Event = customSequelize.define<EventModel>(
        'Event',
        { at: 'TIMESTAMP NULL' },
        { timestamps: false },
      );
      await Event.sync({ force: true });

      const at = new Date('2024-07-15T12:00:00.000Z');
      await Event.create({ at });

      const event = await Event.findOne({ rejectOnEmpty: true });
      expect(new Date(event.at)).to.deep.equal(at);
    });

    for (const timezone of ['+00:00', '+02:00', 'Europe/Amsterdam']) {
      it(`does not return a valid date for zero dates with timezone ${timezone}`, async () => {
        const customSequelize = createSingleTestSequelizeInstance({ timezone });
        const Event = customSequelize.define(
          'Event',
          { timestamp: 'TIMESTAMP NULL', datetime: 'DATETIME NULL' },
          { timestamps: false },
        );
        await Event.sync({ force: true });

        await customSequelize.withConnection(async connection => {
          await customSequelize.query("SET SESSION sql_mode = ''", { connection });
          await customSequelize.query(
            "INSERT INTO `Events` (`timestamp`, `datetime`) VALUES ('0000-00-00 00:00:00', '0000-00-00 00:00:00')",
            { connection },
          );
          await customSequelize.query('SET SESSION sql_mode = DEFAULT', { connection });
        });

        const [row] = await customSequelize.query<{
          timestamp: Date | string | null;
          datetime: Date | string | null;
        }>('SELECT `timestamp`, `datetime` FROM `Events`', { type: QueryTypes.SELECT });

        for (const value of [row.timestamp, row.datetime]) {
          if (dialectName === 'mariadb') {
            expect(value).to.equal(null);
          } else {
            expect(new Date(value!).getTime()).to.be.NaN;
          }
        }
      });
    }

    it('handles named timezones', async function () {
      const NormalUser = this.sequelize.define('user', {});
      const TimezonedUser = this.sequelizeWithNamedTimezone.define('user', {});

      await this.sequelize.sync({ force: true });
      const timezonedUser0 = await TimezonedUser.create({});

      const [normalUser, timezonedUser] = await Promise.all([
        NormalUser.findByPk(timezonedUser0.id),
        TimezonedUser.findByPk(timezonedUser0.id),
      ]);

      // Expect 5 hours difference, in milliseconds, +/- 1 hour for DST
      expect(normalUser.createdAt.getTime() - timezonedUser.createdAt.getTime()).to.be.closeTo(
        60 * 60 * 4 * 1000 * -1,
        60 * 60 * 1000,
      );
    });
  }

  for (const [title, timezone] of [
    ['an invalid timezone', 'Invalid/Timezone'],
    ['an invalid timezone offset', '+01:70'],
  ]) {
    it(`throws a ConnectionError and closes the connection when passing ${title}`, async () => {
      const customSequelize = createSequelizeInstance({ timezone });
      const { connectionManager } = customSequelize.dialect;
      const connectSpy = sinon.spy(connectionManager, 'connect');

      try {
        await expect(customSequelize.authenticate()).to.be.rejectedWith(ConnectionError);
        expect(connectSpy).to.have.been.calledOnce;

        // Some dialects check or set the time zone while connecting, in which case connect() rejects
        // and there is no connection to check. Postgres sets it once connected.
        const connection = await connectSpy.firstCall.returnValue.catch(() => null);
        if (dialectName === 'postgres') {
          expect(connection, 'connect() should have resolved').to.be.ok;
        }

        if (connection) {
          expect(connectionManager.validate(connection), 'the connection was not closed').to.equal(
            false,
          );
        }
      } finally {
        connectSpy.restore();
        await customSequelize.close();
      }
    });
  }

  describe('named timezone in both DST periods', () => {
    useProcessTimezone('Asia/Tokyo');

    const january = new Date('2024-01-15T12:00:00.000Z');
    const july = new Date('2024-07-15T12:00:00.000Z');

    const sessionTimeZoneDateType: DataType =
      (
        {
          mariadb: 'TIMESTAMP NULL',
          mysql: 'TIMESTAMP NULL',
          snowflake: 'TIMESTAMP_LTZ',
        } as Partial<Record<string, string>>
      )[dialectName] ?? DataTypes.DATE;

    async function setup(type: DataType) {
      const customSequelize = createSingleTestSequelizeInstance({
        timezone: 'Europe/Amsterdam',
      });
      const Event = customSequelize.define<EventModel>(
        'Event',
        { at: type },
        { timestamps: false },
      );
      await Event.sync({ force: true });

      const table = customSequelize.queryGenerator.quoteTable(Event);
      const column = customSequelize.queryGenerator.quoteIdentifier('at');

      return { sequelize: customSequelize, Event, table, column };
    }

    async function getInstants(customSequelize: Sequelize, table: string, column: string) {
      const rows = await customSequelize.query<{ at: Date | string }>(
        `SELECT ${column} FROM ${table} ORDER BY ${column} ASC`,
        { type: QueryTypes.SELECT },
      );

      return rows.map(row => new Date(row.at).toISOString());
    }

    it('writes wall-clock times using the offset of their own DST period', async () => {
      const { column, sequelize: customSequelize, table } = await setup(sessionTimeZoneDateType);

      await customSequelize.query(
        `INSERT INTO ${table} (${column}) VALUES ('2024-01-15 13:00:00'), ('2024-07-15 14:00:00')`,
      );

      expect(await getInstants(sequelize, table, column)).to.deep.equal([
        january.toISOString(),
        july.toISOString(),
      ]);
    });

    it('reads wall-clock times using the offset of their own DST period', async () => {
      const { column, sequelize: customSequelize, table } = await setup(sessionTimeZoneDateType);

      await sequelize.query(
        `INSERT INTO ${table} (${column}) VALUES ('2024-01-15 12:00:00'), ('2024-07-15 12:00:00')`,
      );

      expect(await getInstants(customSequelize, table, column)).to.deep.equal([
        january.toISOString(),
        july.toISOString(),
      ]);
    });

    it('stores Date bind parameters of raw queries as the right instant', async () => {
      const { column, sequelize: customSequelize, table } = await setup(sessionTimeZoneDateType);

      await customSequelize.query(`INSERT INTO ${table} (${column}) VALUES ($1), ($2)`, {
        bind: [january, july],
      });

      expect(await getInstants(sequelize, table, column)).to.deep.equal([
        january.toISOString(),
        july.toISOString(),
      ]);
    });

    it('stores Date bind parameters of raw queries as the right wall-clock time', async () => {
      const { column, Event, sequelize: customSequelize, table } = await setup(DataTypes.DATE(3));

      await customSequelize.query(`INSERT INTO ${table} (${column}) VALUES ($1), ($2)`, {
        bind: [january, july],
      });

      const events = await Event.findAll({ order: [['at', 'ASC']] });

      expect(events.map(event => event.at.toISOString())).to.deep.equal([
        january.toISOString(),
        july.toISOString(),
      ]);
    });
  });
});
