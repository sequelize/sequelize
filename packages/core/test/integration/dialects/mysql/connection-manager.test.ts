import { DataTypes } from '@sequelize/core';
import type { MySqlDialect } from '@sequelize/mysql';
import { expect } from 'chai';
import { createSingleTestSequelizeInstance, getTestDialect } from '../../support.js';

const dialect = getTestDialect();

if (dialect === 'mysql') {
  describe('[MYSQL Specific] Connection Manager', () => {
    it('-FOUND_ROWS can be suppressed to get back legacy behavior', async () => {
      const sequelize = createSingleTestSequelizeInstance<MySqlDialect>({
        flags: [],
      });
      const User = sequelize.define('User', { username: DataTypes.STRING });

      await User.sync({ force: true });
      await User.create({ id: 1, username: 'jozef' });

      const [affectedCount] = await User.update(
        { username: 'jozef' },
        {
          where: {
            id: 1,
          },
        },
      );

      // https://github.com/sequelize/sequelize/issues/7184
      expect(affectedCount).to.equal(1);
    });

    it('should acquire a valid connection when keepDefaultTimezone is true', async () => {
      const sequelize = createSingleTestSequelizeInstance({
        keepDefaultTimezone: true,
        pool: { min: 1, max: 1, idle: 5000 },
      });
      const pool = sequelize.pool;

      await sequelize.sync();

      const connection = await pool.acquire();
      expect(sequelize.dialect.connectionManager.validate(connection)).to.be.ok;
      pool.release(connection);
    });
  });
}
