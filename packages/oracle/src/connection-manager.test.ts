import type { ConnectionOptions } from '@sequelize/core';
import {
  AccessDeniedError,
  ConnectionError,
  ConnectionRefusedError,
  ConnectionTimedOutError,
  HostNotReachableError,
  InvalidConnectionError,
  Sequelize,
} from '@sequelize/core';
import type { OracleConnection } from '@sequelize/oracle';
import { OracleDialect } from '@sequelize/oracle';
import { expect } from 'chai';
import oracledb from 'oracledb';
import sinon from 'sinon';

describe('OracleConnectionManager', () => {
  const { connectionManager } = new Sequelize({ dialect: OracleDialect }).dialect;

  afterEach(() => {
    sinon.restore();
  });

  async function getConnectError(options: ConnectionOptions<OracleDialect>): Promise<unknown> {
    try {
      await connectionManager.connect(options);
    } catch (error) {
      return error;
    }

    throw new Error('Expected connect() to reject');
  }

  describe('connect', () => {
    async function getConnectString(options: ConnectionOptions<OracleDialect>) {
      const getConnection = sinon.stub(oracledb, 'getConnection').resolves();
      await connectionManager.connect(options);

      return getConnection.firstCall.args[0].connectString;
    }

    it('builds the connect string from the host, port and database', async () => {
      expect(await getConnectString({ host: 'localhost', port: 1234, database: 'FREEPDB1' })).to.eq(
        'localhost:1234/FREEPDB1',
      );
    });

    it('uses port 1521 by default', async () => {
      expect(await getConnectString({ host: 'localhost', database: 'FREEPDB1' })).to.eq(
        'localhost:1521/FREEPDB1',
      );
    });

    it('omits the database from the connect string if it is not set', async () => {
      expect(await getConnectString({ host: 'localhost' })).to.eq('localhost:1521');
    });

    it('uses the database as the connect string if there is no host', async () => {
      expect(await getConnectString({ database: 'my_tns_alias' })).to.eq('my_tns_alias');
    });

    it('uses the connectString option as is', async () => {
      expect(await getConnectString({ connectString: 'tcps://localhost:2484/FREEPDB1' })).to.eq(
        'tcps://localhost:2484/FREEPDB1',
      );
    });

    it('passes the other connection options to the driver', async () => {
      const connection = {} as OracleConnection;
      const getConnection = sinon.stub(oracledb, 'getConnection').resolves(connection);

      const result = await connectionManager.connect({
        connectString: 'localhost/FREEPDB1',
        username: 'user',
        password: 'password',
        stmtCacheSize: 10,
      });

      expect(result).to.eq(connection);
      expect(getConnection.args).to.deep.eq([
        [
          {
            connectString: 'localhost/FREEPDB1',
            username: 'user',
            password: 'password',
            stmtCacheSize: 10,
          },
        ],
      ]);
    });

    for (const options of [{ host: 'localhost' }, { port: 1521 }, { database: 'FREEPDB1' }]) {
      it(`rejects connectString combined with ${Object.keys(options)[0]}`, async () => {
        const getConnection = sinon.stub(oracledb, 'getConnection').resolves();

        expect(await getConnectError({ connectString: 'localhost/FREEPDB1', ...options }))
          .to.be.instanceOf(Error)
          .with.property(
            'message',
            'connectString and host/database/port cannot be accepted simultaneously. Use only connectString instead.',
          );
        expect(getConnection.callCount).to.eq(0);
      });
    }

    it('rejects if there is no connectString, host or database', async () => {
      const getConnection = sinon.stub(oracledb, 'getConnection').resolves();

      expect(await getConnectError({ port: 1521 }))
        .to.be.instanceOf(Error)
        .with.property('message', 'Either connectString or host/database must be provided');
      expect(getConnection.callCount).to.eq(0);
    });

    const errorCodes = new Map([
      [
        ConnectionRefusedError,
        [
          'ORA-12154',
          'ORA-12505',
          'ORA-12514',
          'ORA-12560',
          'NJS-511',
          'NJS-516',
          'NJS-517',
          'NJS-520',
        ],
      ],
      [AccessDeniedError, ['ORA-01017', 'ORA-28000', 'ORA-28040', 'NJS-506']],
      [HostNotReachableError, ['ORA-12541', 'NJS-503', 'NJS-507', 'NJS-508']],
      [InvalidConnectionError, ['NJS-512', 'NJS-515', 'NJS-518', 'NJS-519']],
      [ConnectionTimedOutError, ['ORA-12170', 'NJS-510']],
      [ConnectionError, ['NJS-500']],
    ]);

    for (const [ErrorClass, codes] of errorCodes) {
      for (const code of codes) {
        it(`rejects with ${ErrorClass.name} for ${code}`, async () => {
          const driverError = new Error(`${code}: message of the driver`);
          sinon.stub(oracledb, 'getConnection').rejects(driverError);

          const error = await getConnectError({ host: 'localhost' });

          expect(error).to.have.property('constructor', ErrorClass);
          expect(error).to.have.property('cause', driverError);
        });
      }
    }
  });

  describe('disconnect', () => {
    function createConnection(isHealthy: boolean, closeError: Error | null = null) {
      const close = sinon.spy((callback: (error: Error | null) => void) => callback(closeError));

      return { close, connection: { isHealthy: () => isHealthy, close } as any };
    }

    it('closes the connection', async () => {
      const { close, connection } = createConnection(true);

      await connectionManager.disconnect(connection);

      expect(close.callCount).to.eq(1);
    });

    it('does not close a connection that is already closed', async () => {
      const { close, connection } = createConnection(false);

      await connectionManager.disconnect(connection);

      expect(close.callCount).to.eq(0);
    });

    it('rejects if closing the connection fails', async () => {
      const closeError = new Error('NJS-500: connection to the database server was broken');
      const { connection } = createConnection(true, closeError);

      const error = await connectionManager.disconnect(connection).then(
        () => null,
        (error_: unknown) => error_,
      );

      expect(error).to.eq(closeError);
    });
  });

  describe('validate', () => {
    it('returns whether the connection is healthy', () => {
      expect(connectionManager.validate({ isHealthy: () => true } as OracleConnection)).to.eq(true);
      expect(connectionManager.validate({ isHealthy: () => false } as OracleConnection)).to.eq(
        false,
      );
    });
  });

  it('configures the driver to return CLOBs as strings and BLOBs as buffers', async () => {
    sinon.stub(oracledb, 'getConnection').resolves();
    await connectionManager.connect({ host: 'localhost' });

    expect(oracledb.fetchAsString).to.deep.eq([oracledb.CLOB]);
    expect(oracledb.fetchAsBuffer).to.deep.eq([oracledb.BLOB]);
  });
});
