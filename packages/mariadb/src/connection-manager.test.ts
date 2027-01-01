import type { Options } from '@sequelize/core';
import { ConnectionError, Sequelize } from '@sequelize/core';
import type { MariaDbConnectionOptions } from '@sequelize/mariadb';
import { MariaDbDialect } from '@sequelize/mariadb';
import { expect } from 'chai';
import type { ConnectionConfig } from 'mariadb';
import { EventEmitter } from 'node:events';
import sinon from 'sinon';

const JANUARY = new Date('2024-01-15T12:00:00Z');
const JULY = new Date('2024-07-15T12:00:00Z');

describe('MariaDbConnectionManager#connect', () => {
  it('throws a ConnectionError when the named time zone is invalid', async () => {
    let createConnectionCalled = false;
    const sequelize = new Sequelize<MariaDbDialect>({
      dialect: MariaDbDialect,
      timezone: 'Invalid/Timezone',
      mariaDbModule: {
        async createConnection() {
          createConnectionCalled = true;
          throw new Error('createConnection should not be called');
        },
      } as any,
    });

    const error = await sequelize.dialect.connectionManager.connect({}).then(
      () => null,
      (error_: unknown) => error_,
    );

    expect(error).to.be.instanceOf(ConnectionError);
    expect((error as ConnectionError).cause).to.have.property(
      'message',
      'Invalid time zone: Invalid/Timezone',
    );
    expect(createConnectionCalled).to.equal(false);
  });
});

describe('MariaDbConnectionManager session time zone', () => {
  let clock: sinon.SinonFakeTimers;

  beforeEach(() => {
    clock = sinon.useFakeTimers({ now: JANUARY, toFake: ['Date'] });
  });

  afterEach(() => {
    clock.restore();
  });

  function setDate(date: Date) {
    clock.setSystemTime(date);
  }

  async function connect(
    options: Partial<Options<MariaDbDialect>>,
    connectionConfig: MariaDbConnectionOptions = {},
  ) {
    let driverConfig: ConnectionConfig = {};
    const sequelize = new Sequelize<MariaDbDialect>({
      dialect: MariaDbDialect,
      mariaDbModule: {
        async createConnection(config: ConnectionConfig) {
          driverConfig = config;

          return Object.assign(new EventEmitter(), {
            serverVersion: () => '11.8.9-MariaDB',
            isValid: () => true,
          });
        },
      } as any,
      ...options,
    });
    const { connectionManager } = sequelize.dialect;
    const connection = await connectionManager.connect(connectionConfig);

    return { connectionManager, connection, driverConfig };
  }

  for (const [date, offset] of [
    [JANUARY, '+01:00'],
    [JULY, '+02:00'],
  ] as const) {
    it(`uses the time zone name, or ${offset} if the server does not know it, on ${date.toISOString()}`, async () => {
      setDate(date);
      const { driverConfig } = await connect({ timezone: 'Europe/Amsterdam' });

      expect(driverConfig.initSql).to.equal(
        `SET time_zone = IF(CONVERT_TZ('2000-01-01 00:00:00', '+00:00', 'Europe/Amsterdam') IS NULL, '${offset}', 'Europe/Amsterdam')`,
      );
      expect(driverConfig).not.to.have.property('timezone');
    });
  }

  it('sets UTC offsets directly, after the initSql option', async () => {
    const { driverConfig } = await connect({ timezone: '-04:00' }, { initSql: 'SET @a = 1' });

    expect(driverConfig.initSql).to.deep.equal(['SET @a = 1', `SET time_zone = '-04:00'`]);
    expect(driverConfig).not.to.have.property('timezone');
  });

  it('does not set the session time zone if keepDefaultTimezone is true', async () => {
    const { driverConfig } = await connect({
      timezone: 'Europe/Amsterdam',
      keepDefaultTimezone: true,
    });

    expect(driverConfig).not.to.have.property('initSql');
    expect(driverConfig).not.to.have.property('timezone');
  });

  it('invalidates connections opened with a named time zone once its offset changes', async () => {
    const named = await connect({ timezone: 'Europe/Amsterdam' });
    const offset = await connect({ timezone: '+01:00' });
    const kept = await connect({ timezone: 'Europe/Amsterdam', keepDefaultTimezone: true });

    expect(named.connectionManager.validate(named.connection)).to.equal(true);

    setDate(JULY);

    expect(named.connectionManager.validate(named.connection)).to.equal(false);
    expect(offset.connectionManager.validate(offset.connection)).to.equal(true);
    expect(kept.connectionManager.validate(kept.connection)).to.equal(true);
  });
});
