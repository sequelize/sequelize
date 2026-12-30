import { Sequelize } from '@sequelize/core';
import type { PostgresConnectionOptions } from '@sequelize/postgres';
import { PostgresDialect } from '@sequelize/postgres';
import { expect } from 'chai';
import { EventEmitter } from 'node:events';
import { Duplex } from 'node:stream';
import pg from 'pg';

const HSTORE_OID = 90_001;
const HSTORE_ARRAY_OID = 90_002;

async function buildConnectionManager() {
  const sequelize = new Sequelize({ dialect: PostgresDialect, pgModule: pg });

  (sequelize as { query: unknown }).query = async () => [
    { rows: [{ typname: 'hstore', typtype: 'b', oid: HSTORE_OID, typarray: HSTORE_ARRAY_OID }] },
  ];

  await sequelize.dialect.connectionManager.refreshDynamicOids();

  return sequelize.dialect.connectionManager;
}

describe('PostgresConnectionManager#getTypeParser', () => {
  it('returns the dialect parser for a type it knows', async () => {
    const connectionManager = await buildConnectionManager();

    expect(connectionManager.getTypeParser(HSTORE_OID, 'text')('"a"=>"b"')).to.deep.equal({
      a: 'b',
    });
  });

  it('requires a connection for the parsers of pg', async () => {
    const { connectionManager } = new Sequelize({ dialect: PostgresDialect }).dialect;

    expect(() => connectionManager.getTypeParser(23, 'text')).to.throw(
      'only available after Sequelize has connected',
    );
  });

  it('caches parsers per type', async () => {
    const connectionManager = await buildConnectionManager();

    expect(connectionManager.getTypeParser(HSTORE_OID, 'text')).to.equal(
      connectionManager.getTypeParser(HSTORE_OID, 'text'),
    );
  });

  it('treats an omitted format as the text format', async () => {
    const connectionManager = await buildConnectionManager();

    expect(connectionManager.getTypeParser(HSTORE_OID)).to.equal(
      connectionManager.getTypeParser(HSTORE_OID, 'text'),
    );
  });

  it('does not hand out a text parser for the binary format', async () => {
    const connectionManager = await buildConnectionManager();

    const textParser = connectionManager.getTypeParser(HSTORE_OID, 'text');
    const binaryParser = connectionManager.getTypeParser(HSTORE_OID, 'binary');

    expect(binaryParser).to.not.equal(textParser);
    expect(binaryParser(Buffer.from('"a"=>"b"'))).to.equal('"a"=>"b"');
  });

  it('does not hand out a binary parser for the text format', async () => {
    const connectionManager = await buildConnectionManager();

    const binaryParser = connectionManager.getTypeParser(HSTORE_OID, 'binary');
    const textParser = connectionManager.getTypeParser(HSTORE_OID, 'text');

    expect(textParser).to.not.equal(binaryParser);
    expect(textParser('"a"=>"b"')).to.deep.equal({ a: 'b' });
  });

  it('parses arrays with the text parser of their base type', async () => {
    const connectionManager = await buildConnectionManager();

    expect(
      connectionManager.getTypeParser(HSTORE_ARRAY_OID, 'text')('{"\\"a\\"=>\\"b\\""}'),
    ).to.deep.equal([{ a: 'b' }]);
  });
});

class FakePgClient extends EventEmitter {
  // connect() listens to the protocol connection for server parameters.
  readonly connection = new EventEmitter();

  connect(callback: (error: Error | null) => void) {
    process.nextTick(() => {
      callback(null);
    });
  }

  async query() {
    return { rows: [] };
  }
}

describe('PostgresConnectionManager#initializeConnection', () => {
  it('loads the OID catalog in array mode and registers its type parsers', async () => {
    const sequelize = new Sequelize({
      dialect: PostgresDialect,
      pgModule: { Client: FakePgClient } as any,
    });
    const { connectionManager } = sequelize.dialect;
    const connection = await connectionManager.connect({});
    const queries: Array<string | { rowMode: string }> = [];

    Object.assign(connection, {
      async query(input: string | { rowMode: string }) {
        queries.push(input);

        return {
          rows:
            typeof input === 'string'
              ? []
              : [['hstore', 'b', HSTORE_OID, HSTORE_ARRAY_OID, null, null, null]],
        };
      },
    });

    await connectionManager.initializeConnection(connection);

    expect(queries.at(-1)).to.have.property('rowMode', 'array');
    expect(
      connectionManager.getTypeParser(HSTORE_ARRAY_OID, 'text')('{"\\"a\\"=>\\"b\\""}'),
    ).to.deep.equal([{ a: 'b' }]);
  });

  it('only replaces the placeholder error listener', async () => {
    const sequelize = new Sequelize({
      dialect: PostgresDialect,
      pgModule: { Client: FakePgClient } as any,
    });
    const { connectionManager } = sequelize.dialect;

    const connection = await connectionManager.connect({});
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

describe('PostgresConnectionManager#connect with pg-native', () => {
  const nativeDescriptor = Object.getOwnPropertyDescriptor(pg, 'native')!;
  const originalSslMode = process.env.PGSSLMODE;

  before(() => {
    Object.defineProperty(pg, 'native', {
      configurable: true,
      value: { Client: FakePgClient },
    });
  });

  beforeEach(() => {
    delete process.env.PGSSLMODE;
  });

  after(() => {
    Object.defineProperty(pg, 'native', nativeDescriptor);

    if (originalSslMode === undefined) {
      delete process.env.PGSSLMODE;
    } else {
      process.env.PGSSLMODE = originalSslMode;
    }
  });

  async function connect(options: PostgresConnectionOptions) {
    const sequelize = new Sequelize({ dialect: PostgresDialect, native: true });

    return sequelize.dialect.connectionManager.connect(options);
  }

  async function getConnectError(options: PostgresConnectionOptions): Promise<string> {
    try {
      await connect(options);
    } catch (error) {
      return (error as Error).message;
    }

    throw new Error('Expected connect to throw');
  }

  const rejectedOptions: Array<[expected: string, options: PostgresConnectionOptions]> = [
    ['binary', { binary: true }],
    ['idle_in_transaction_session_timeout', { idle_in_transaction_session_timeout: 1000 }],
    ['keepAliveInitialDelayMillis', { keepAliveInitialDelayMillis: 1000 }],
    ['lock_timeout', { lock_timeout: 1000 }],
    ['statement_timeout', { statement_timeout: 1000 }],
    ['stream', { stream: () => new Duplex() }],
    ['keepAlive: false', { keepAlive: false }],
    ['password as a function', { password: () => 'password' }],
    ['connectionTimeoutMillis below 1000', { connectionTimeoutMillis: 500 }],
    ['ssl.rejectUnauthorized', { ssl: { sslmode: 'require', rejectUnauthorized: false } }],
    ['ssl.ca, ssl.key', { ssl: { sslmode: 'verify-full', ca: 'ca', key: 'key' } }],
    ['lock_timeout, statement_timeout', { lock_timeout: 1000, statement_timeout: 1000 }],
  ];

  for (const [expected, options] of rejectedOptions) {
    it(`rejects ${expected}`, async () => {
      expect(await getConnectError(options)).to.equal(
        `These options have no effect with pg-native: ${expected}.`,
      );
    });
  }

  for (const ssl of [true, {}, { rejectUnauthorized: true }]) {
    it(`rejects ssl: ${JSON.stringify(ssl)} because it has no sslmode`, async () => {
      expect(await getConnectError({ ssl })).to.equal(
        `These options have no effect with pg-native: ssl without sslmode. To use SSL, set ssl: { sslmode: 'require' }.`,
      );
    });
  }

  it('accepts the options that pg-native uses', async () => {
    await connect({
      application_name: 'app',
      connectionTimeoutMillis: 1000,
      keepAlive: true,
      password: 'password',
      query_timeout: 500,
      ssl: {
        sslmode: 'verify-full',
        sslcert: 'client.crt',
        sslkey: 'client.key',
        sslrootcert: 'ca.crt',
      },
    });
  });

  it('accepts an ssl object without sslmode if PGSSLMODE is set', async () => {
    process.env.PGSSLMODE = 'verify-full';

    await connect({ ssl: { sslrootcert: 'ca.crt' } });
    expect(await getConnectError({ ssl: { ca: 'ca' } })).to.equal(
      'These options have no effect with pg-native: ssl.ca.',
    );
    expect(await getConnectError({ ssl: true })).to.include('ssl without sslmode');
  });

  it('accepts options that are turned off', async () => {
    await connect({
      binary: false,
      connectionTimeoutMillis: 0,
      lock_timeout: 0,
      ssl: false,
      statement_timeout: false,
    });
    await connect({ ssl: { sslmode: 'require', ca: undefined } });
  });

  it('rejects if pg-native is not installed', async () => {
    const fakeDescriptor = Object.getOwnPropertyDescriptor(pg, 'native')!;
    Object.defineProperty(pg, 'native', { configurable: true, value: null });

    try {
      expect(await getConnectError({})).to.include('"pg-native" module is not installed');
    } finally {
      Object.defineProperty(pg, 'native', fakeDescriptor);
    }
  });

  it('does not reject these options without pg-native', async () => {
    const sequelize = new Sequelize({
      dialect: PostgresDialect,
      pgModule: { Client: FakePgClient } as any,
    });

    await sequelize.dialect.connectionManager.connect({ ssl: true, statement_timeout: 1000 });
  });
});
