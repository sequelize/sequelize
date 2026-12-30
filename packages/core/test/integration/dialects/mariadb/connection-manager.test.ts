import {
  AccessDeniedError,
  ConnectionError,
  ConnectionRefusedError,
  HostNotFoundError,
  HostNotReachableError,
} from '@sequelize/core';
import type { MariaDbDialect } from '@sequelize/mariadb';
import { expect } from 'chai';
import * as Support from '../../support.js';

const dialect = Support.getTestDialect();
const env = process.env;

describe('[MARIADB Specific] Connection Manager', () => {
  if (dialect !== 'mariadb') {
    return;
  }

  it('has existing init SQL', async () => {
    const sequelize = Support.createSingleTestSequelizeInstance<MariaDbDialect>({
      initSql: `SET @myUserVariable='myValue'`,
    });
    const res = await sequelize.query('SELECT @myUserVariable');
    expect(res[0]).to.deep.equal([{ '@myUserVariable': 'myValue' }]);
    await sequelize.close();
  });

  it('has existing init SQL array', async () => {
    const sequelize = Support.createSingleTestSequelizeInstance<MariaDbDialect>({
      initSql: [`SET @myUserVariable1='myValue'`, `SET @myUserVariable2='myValue'`],
    });
    const res = await sequelize.query('SELECT @myUserVariable1, @myUserVariable2');
    expect(res[0]).to.deep.equal([
      { '@myUserVariable1': 'myValue', '@myUserVariable2': 'myValue' },
    ]);
    await sequelize.close();
  });

  describe('Errors', () => {
    const testHost =
      env.MARIADB_PORT_3306_TCP_ADDR || env.SEQ_MARIADB_HOST || env.SEQ_HOST || '127.0.0.1';

    it('Connection timeout', async () => {
      const sequelize = Support.createSingleTestSequelizeInstance<MariaDbDialect>({
        host: testHost,
        port: 65_535,
        connectTimeout: 500,
      });
      await expect(sequelize.pool.acquire()).to.have.been.rejectedWith(ConnectionError);

      await sequelize.close();
    });

    it('ECONNREFUSED', async () => {
      const sequelize = Support.createSingleTestSequelizeInstance<MariaDbDialect>({
        host: testHost,
        port: 65_535,
      });
      await expect(sequelize.pool.acquire()).to.have.been.rejectedWith(ConnectionRefusedError);

      await sequelize.close();
    });

    it('ENOTFOUND', async () => {
      const sequelize = Support.createSingleTestSequelizeInstance<MariaDbDialect>({
        host: 'http://wowow.example.com',
      });
      await expect(sequelize.pool.acquire()).to.have.been.rejectedWith(HostNotFoundError);

      await sequelize.close();
    });

    it('EHOSTUNREACH', async () => {
      const sequelize = Support.createSingleTestSequelizeInstance<MariaDbDialect>({
        host: '255.255.255.255',
      });
      await expect(sequelize.pool.acquire()).to.have.been.rejectedWith(HostNotReachableError);

      await sequelize.close();
    });

    it('ER_ACCESS_DENIED_ERROR | ELOGIN', async () => {
      const sequelize = Support.createSingleTestSequelizeInstance<MariaDbDialect>({
        database: 'db',
        user: 'was',
        password: 'ddsd',
      });

      await expect(sequelize.pool.acquire()).to.have.been.rejectedWith(AccessDeniedError);

      await sequelize.close();
    });
  });
});
