import { ConnectionError, Sequelize } from '@sequelize/core';
import { PostgresDialect } from '@sequelize/postgres';
import { expect } from 'chai';
import { EventEmitter } from 'node:events';

// Setup now runs after connect(), before the pool owns the connection.
// Exercise the real dialect methods so cleanup cannot silently move back into connect().
describe('Postgres connection setup cleanup', () => {
  for (const stage of ['timezone setup', 'OID refresh']) {
    for (const teardownFails of [false, true]) {
      it(`preserves the ${stage} error when teardown ${teardownFails ? 'fails' : 'succeeds'}`, async () => {
        const setupError = new Error(`${stage} failed`);
        const teardownError = new Error('connection teardown failed');
        let endCalls = 0;
        const queryCalls: string[] = [];

        class FailingPgClient extends EventEmitter {
          readonly connection = new EventEmitter();

          connect(callback: (error: Error | null) => void) {
            callback(null);
          }

          async query(sql: string) {
            queryCalls.push(sql);
            if (stage === 'timezone setup' || sql.includes('WITH ranges AS')) {
              throw setupError;
            }

            return { rows: [] };
          }

          async end() {
            endCalls += 1;
            if (teardownFails) {
              throw teardownError;
            }
          }
        }

        const sequelize = new Sequelize({
          dialect: PostgresDialect,
          pgModule: { Client: FailingPgClient } as any,
          databaseVersion: '17.0.0',
          timezone: 'Asia/Kolkata',
          clientMinMessages: false,
          standardConformingStrings: false,
        });

        try {
          const error = await sequelize.pool.acquire().then(
            () => null,
            (error_: unknown) => error_,
          );

          expect(error).to.be.instanceOf(ConnectionError);
          expect((error as ConnectionError).cause).to.equal(setupError);
          expect(endCalls).to.equal(1);
          expect(queryCalls[0]).to.equal("SET TIME ZONE 'Asia/Kolkata';");
          if (stage === 'OID refresh') {
            expect(queryCalls[1]).to.include('WITH ranges AS');
          }

          expect(sequelize.pool.size).to.equal(0);
        } finally {
          await sequelize.close();
        }
      });
    }
  }
});

const HSTORE_OID = 90_001;
const HSTORE_ARRAY_OID = 90_002;

async function buildConnectionManager() {
  const sequelize = new Sequelize({ dialect: PostgresDialect });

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
