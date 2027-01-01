import type { AbstractConnection, ConnectionOptions } from '@sequelize/core';
import {
  AbstractConnectionManager,
  ConnectionError,
  ConnectionRefusedError,
} from '@sequelize/core';
import { removeUndefined } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/object.js';
import { inspect, isError } from '@sequelize/utils';
import type * as IbmDb from 'ibm_db';
import { callIbmDb } from './_internal/call-ibm-db.js';
import type { Db2Dialect } from './dialect.js';

export interface Db2Connection extends AbstractConnection, IbmDb.Database {}

export interface Db2ConnectionOptions {
  /**
   * ODBC "DATABASE" parameter
   */
  database?: string;

  /**
   * ODBC "HOSTNAME" parameter
   */
  hostname?: string;

  /**
   * Additional ODBC parameters. Used to build the connection string.
   */
  odbcOptions?: Record<string, string>;

  /**
   * ODBC "PWD" parameter
   */
  password?: string;

  /**
   * ODBC "PORT" parameter
   */
  port?: number | string;

  /**
   * Sets ODBC "Security" parameter to SSL
   */
  ssl?: boolean;

  /**
   * ODBC "SSLServerCertificate" parameter
   */
  sslServerCertificate?: string;

  /**
   * ODBC "UID" parameter
   */
  username?: string;
}

export type IbmDbModule = typeof IbmDb;

/**
 * DB2 Connection Manager
 *
 * Get connections, validate and disconnect them.
 * AbstractConnectionManager pooling use it to handle DB2 specific connections
 * Use https://github.com/ibmdb/node-ibm_db to connect with DB2 server
 */
export class Db2ConnectionManager extends AbstractConnectionManager<Db2Dialect, Db2Connection> {
  #lib: IbmDbModule | undefined;

  async #loadLib(): Promise<IbmDbModule> {
    this.#lib ??= this.dialect.options.ibmDbModule ?? (await import('ibm_db'));

    return this.#lib;
  }

  /**
   * Connects to DB2 databases based on config.
   *
   * @param config
   */
  async connect(config: ConnectionOptions<Db2Dialect>): Promise<Db2Connection> {
    const connectionConfig: Record<string, string> = removeUndefined({
      DATABASE: config.database,
      HOSTNAME: config.hostname,
      PORT: config.port ? String(config.port) : '50000',
      UID: config.username,
      PWD: config.password,
      SSLServerCertificate: config.sslServerCertificate,
    });

    if (config.ssl) {
      connectionConfig.Security = 'SSL';
    }

    if (config.odbcOptions) {
      for (const optionName of Object.keys(config.odbcOptions)) {
        if (connectionConfig[optionName]) {
          throw new Error(
            `Key ${inspect(optionName)} in "odbcOptions" was already set by a built-in option`,
          );
        }

        connectionConfig[optionName] = config.odbcOptions[optionName];
      }
    }

    const lib = await this.#loadLib();

    // TODO: add relevant Database options to the connection options of this dialect
    const connection: Db2Connection = new lib.Database();

    try {
      // ibm_db's ConnStr type requires PROTOCOL and has no index signature, but open() accepts any ODBC keywords
      await callIbmDb(callback =>
        connection.open(connectionConfig as unknown as IbmDb.ConnStr, callback),
      );
    } catch (error) {
      if (!isError(error)) {
        throw error;
      }

      if (error.message.includes('SQL30081N')) {
        throw new ConnectionRefusedError(error);
      }

      throw new ConnectionError(error);
    }

    return connection;
  }

  async disconnect(connection: Db2Connection) {
    // Don't disconnect a connection that is already disconnected
    if (!connection.connected) {
      return;
    }

    await callIbmDb(callback => connection.close(callback));
  }

  validate(connection: Db2Connection): boolean {
    return connection.connected;
  }
}
