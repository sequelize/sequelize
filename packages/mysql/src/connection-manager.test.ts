import type { ConnectionOptions, Options } from '@sequelize/core';
import { ConnectionError, Sequelize } from '@sequelize/core';
import { MySqlDialect } from '@sequelize/mysql';
import { expect } from 'chai';
import type { ConnectionOptions as MySql2ConnectionOptions, TypeCastField } from 'mysql2';
import { EventEmitter } from 'node:events';
import sinon from 'sinon';

const JANUARY = new Date('2024-01-15T12:00:00Z');
const JULY = new Date('2024-07-15T12:00:00Z');

type QueryCallback = (error: Error | null) => void;

class FakeMySqlConnection extends EventEmitter {
  destroyCallCount = 0;
  endCallCount = 0;
  queries: string[] = [];
  stream = { destroyed: false };

  constructor(private readonly queryError: Error | null) {
    super();

    // mysql2 emits "connect" once the handshake succeeded.
    process.nextTick(() => {
      this.emit('connect');
    });
  }

  query(sql: string, callback: QueryCallback): void {
    this.queries.push(sql);
    process.nextTick(() => {
      callback(this.queryError);
    });
  }

  destroy(): void {
    this.destroyCallCount++;
  }

  end(callback?: (error?: Error | null) => void): void {
    this.endCallCount++;
    process.nextTick(() => {
      callback?.();
    });
  }
}

function createSequelizeWithFakeMysql2(
  queryError: Error | null,
  timezone: string = '+05:30',
  options?: Partial<Options<MySqlDialect>>,
): {
  sequelize: Sequelize<MySqlDialect>;
  connectionConfig: ConnectionOptions<MySqlDialect>;
  getConnections(): FakeMySqlConnection[];
  getMySql2Options(): MySql2ConnectionOptions[];
} {
  const connections: FakeMySqlConnection[] = [];
  const mysql2Options: MySql2ConnectionOptions[] = [];

  const mysql2Module = {
    createConnection(driverOptions: MySql2ConnectionOptions) {
      mysql2Options.push(driverOptions);
      const connection = new FakeMySqlConnection(queryError);
      connections.push(connection);

      return connection;
    },
  } as any;

  const sequelize = new Sequelize<MySqlDialect>({
    dialect: MySqlDialect,
    host: 'localhost',
    port: 3306,
    user: 'user',
    password: 'password',
    database: 'db',
    timezone,
    mysql2Module,
    ...options,
  });

  const connectionConfig: ConnectionOptions<MySqlDialect> = {
    host: 'localhost',
    port: 3306,
    user: 'user',
    password: 'password',
    database: 'db',
  };

  return {
    sequelize,
    connectionConfig,
    getConnections: () => connections,
    getMySql2Options: () => mysql2Options,
  };
}

describe('MySqlConnectionManager#initializeConnection', () => {
  it('sets the session time zone and resolves when the query succeeds', async () => {
    const { sequelize, connectionConfig, getConnections } = createSequelizeWithFakeMysql2(null);
    const { connectionManager } = sequelize.dialect;

    const connection = await connectionManager.connect(connectionConfig);

    const [fakeConnection] = getConnections();
    expect(connection).to.equal(fakeConnection);
    expect(fakeConnection.queries).to.deep.equal([]);

    await connectionManager.initializeConnection(connection);

    expect(fakeConnection.queries).to.deep.equal([`SET time_zone = '+05:30'`]);
    expect(fakeConnection.destroyCallCount).to.equal(0);
    expect(fakeConnection.endCallCount).to.equal(0);
  });

  // https://github.com/sequelize/sequelize/issues/18266
  it('destroys the connection when the SET time_zone query fails', async () => {
    const queryError = new Error(
      'Query declined - system memory is critically low. This action was taken to protect system stability.',
    );
    const { sequelize, connectionConfig, getConnections } =
      createSequelizeWithFakeMysql2(queryError);

    const { connectionManager } = sequelize.dialect;
    const connection = await connectionManager.connect(connectionConfig);

    const error = await connectionManager.initializeConnection(connection).then(
      () => null,
      (error_: unknown) => error_,
    );

    expect(error).to.be.instanceOf(ConnectionError);
    expect((error as ConnectionError).cause).to.equal(queryError);

    const [fakeConnection] = getConnections();
    expect(fakeConnection.queries).to.deep.equal([`SET time_zone = '+05:30'`]);
    expect(fakeConnection.destroyCallCount).to.equal(1);
    expect(fakeConnection.endCallCount).to.equal(0);
  });

  it('destroys the connection when the named time zone is invalid', async () => {
    const { sequelize, connectionConfig, getConnections } = createSequelizeWithFakeMysql2(
      null,
      'Invalid/Timezone',
    );
    const { connectionManager } = sequelize.dialect;
    const connection = await connectionManager.connect(connectionConfig);

    const error = await connectionManager.initializeConnection(connection).then(
      () => null,
      (error_: unknown) => error_,
    );

    expect(error).to.be.instanceOf(ConnectionError);
    expect((error as ConnectionError).cause).to.have.property(
      'message',
      'Invalid time zone: Invalid/Timezone',
    );

    const [fakeConnection] = getConnections();
    expect(fakeConnection.queries).to.deep.equal([]);
    expect(fakeConnection.destroyCallCount).to.equal(1);
    expect(fakeConnection.endCallCount).to.equal(0);
  });

  it('only replaces the placeholder error listener', async () => {
    const { sequelize, connectionConfig } = createSequelizeWithFakeMysql2(null);
    const { connectionManager } = sequelize.dialect;

    const connection = await connectionManager.connect(connectionConfig);
    const otherListener = () => {};

    connection.on('error', otherListener);
    expect(connection.listenerCount('error')).to.equal(2);

    await connectionManager.initializeConnection(connection);

    const listeners = connection.listeners('error');
    expect(listeners).to.have.length(2);
    expect(listeners).to.include(otherListener);

    // The other listener is the real handler, which destroys the connection.
    const destroyed: unknown[] = [];
    Object.assign(sequelize.pool, {
      async destroy(destroyedConnection: unknown) {
        destroyed.push(destroyedConnection);
      },
    });
    connection.emit('error', Object.assign(new Error('connection lost'), { code: 'ECONNRESET' }));
    expect(destroyed).to.have.length(1);
    expect(destroyed[0]).to.equal(connection);
  });
});

describe('MySqlConnectionManager typeCast', () => {
  it('returns BIGINT values as strings without zero padding', async () => {
    const { sequelize, connectionConfig, getMySql2Options } = createSequelizeWithFakeMysql2(null);
    await sequelize.dialect.connectionManager.connect(connectionConfig);

    const [{ typeCast }] = getMySql2Options();
    if (typeof typeCast !== 'function') {
      throw new TypeError('typeCast should be a function');
    }

    const field = { type: 'LONGLONG' } as TypeCastField;

    expect(typeCast(field, () => 7)).to.equal('7');
    expect(typeCast(field, () => '-9223372036854775808')).to.equal('-9223372036854775808');
    expect(typeCast(field, () => '00009007199254740993')).to.equal('9007199254740993');
    expect(typeCast(field, () => null)).to.equal(null);
  });
});

describe('MySqlConnectionManager session time zone', () => {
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

  async function connect(timezone: string, options?: Partial<Options<MySqlDialect>>) {
    const { sequelize, connectionConfig, getConnections, getMySql2Options } =
      createSequelizeWithFakeMysql2(null, timezone, options);
    const { connectionManager } = sequelize.dialect;
    const connection = await connectionManager.connect(connectionConfig);
    await connectionManager.initializeConnection(connection);

    return {
      connectionManager,
      connection,
      fakeConnection: getConnections()[0],
      mysql2Options: getMySql2Options()[0],
    };
  }

  for (const [date, offset] of [
    [JANUARY, '+01:00'],
    [JULY, '+02:00'],
  ] as const) {
    it(`uses the time zone name, or ${offset} if the server does not know it, on ${date.toISOString()}`, async () => {
      setDate(date);
      const { fakeConnection } = await connect('Europe/Amsterdam');

      expect(fakeConnection.queries).to.deep.equal([
        `SET time_zone = IF(CONVERT_TZ('2000-01-01 00:00:00', '+00:00', 'Europe/Amsterdam') IS NULL, '${offset}', 'Europe/Amsterdam')`,
      ]);
    });
  }

  it('only passes UTC offsets to mysql2, which does not support time zone names', async () => {
    const named = await connect('Europe/Amsterdam');
    const offset = await connect('-04:00');

    expect(named.mysql2Options).not.to.have.property('timezone');
    expect(offset.mysql2Options.timezone).to.equal('-04:00');
  });

  it('does not set the session time zone if keepDefaultTimezone is true', async () => {
    const { fakeConnection } = await connect('Europe/Amsterdam', { keepDefaultTimezone: true });

    expect(fakeConnection.queries).to.deep.equal([]);
  });

  it('invalidates connections opened with a named time zone once its offset changes', async () => {
    const named = await connect('Europe/Amsterdam');
    const offset = await connect('+01:00');
    const kept = await connect('Europe/Amsterdam', { keepDefaultTimezone: true });

    expect(named.connectionManager.validate(named.connection)).to.equal(true);

    setDate(JULY);

    expect(named.connectionManager.validate(named.connection)).to.equal(false);
    expect(offset.connectionManager.validate(offset.connection)).to.equal(true);
    expect(kept.connectionManager.validate(kept.connection)).to.equal(true);
  });
});
