import {
  AccessDeniedError,
  ConnectionRefusedError,
  HostNotFoundError,
  HostNotReachableError,
} from '@sequelize/core';
import type { MsSqlDialect } from '@sequelize/mssql';
import { expect } from 'chai';
import * as Support from '../../support.js';

const dialectName = Support.getTestDialect();

describe('[MSSQL Specific] Connection Manager', () => {
  if (dialectName !== 'mssql') {
    return;
  }

  describe('Errors', () => {
    // TODO [>=7.0.0-beta]: Refactor so this is the only connection it tries to connect with
    it.skip('ECONNREFUSED', async () => {
      const sequelize = Support.createSingleTestSequelizeInstance<MsSqlDialect>({
        server: '127.0.0.1',
        port: 34_237,
      });
      await expect(sequelize.pool.acquire()).to.have.been.rejectedWith(ConnectionRefusedError);

      await sequelize.close();
    });

    it('ENOTFOUND', async () => {
      const sequelize = Support.createSingleTestSequelizeInstance<MsSqlDialect>({
        server: 'wowow.example.com',
      });
      await expect(sequelize.pool.acquire()).to.have.been.rejectedWith(HostNotFoundError);

      await sequelize.close();
    });

    // TODO [>=7.0.0-beta]: Refactor so this is the only connection it tries to connect with
    it.skip('EHOSTUNREACH', async () => {
      const sequelize = Support.createSingleTestSequelizeInstance<MsSqlDialect>({
        server: '255.255.255.255',
      });
      await expect(sequelize.pool.acquire()).to.have.been.rejectedWith(HostNotReachableError);

      await sequelize.close();
    });

    it('ER_ACCESS_DENIED_ERROR | ELOGIN', async () => {
      const sequelize = Support.createSingleTestSequelizeInstance<MsSqlDialect>({
        database: 'db',
        authentication: {
          type: 'default',
          options: {
            userName: 'was',
            password: 'ddsd',
          },
        },
      });
      await expect(sequelize.pool.acquire()).to.have.been.rejectedWith(AccessDeniedError);

      await sequelize.close();
    });
  });
});
