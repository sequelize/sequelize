import { DataTypes, QueryTypes, TransactionType } from '@sequelize/core';
import { expect } from 'chai';
import { setTimeout as delay } from 'node:timers/promises';
import {
  createSingleTransactionalTestSequelizeInstance,
  getTestDialect,
  sequelize,
} from '../../support.js';

if (getTestDialect() === 'sqlite3') {
  describe('[SQLITE Specific] queries', () => {
    describe('bind parameters', () => {
      it('binds integers as INTEGER', async () => {
        const rows = await sequelize.query(
          `SELECT typeof($value) AS type, $value / 2 AS division, $value || '' AS text`,
          { bind: { value: 3 }, type: QueryTypes.SELECT },
        );

        expect(rows).to.deep.equal([{ type: 'integer', division: 1, text: '3' }]);
      });

      it('binds floating point numbers as REAL', async () => {
        const rows = await sequelize.query('SELECT typeof($value) AS type, $value AS value', {
          bind: { value: 1.5 },
          type: QueryTypes.SELECT,
        });

        expect(rows).to.deep.equal([{ type: 'real', value: 1.5 }]);
      });

      it('supports booleans, null, strings and buffers', async () => {
        const rows = await sequelize.query('SELECT $1 AS a, $2 AS b, $3 AS c, $4 AS d, $5 AS e', {
          bind: [true, false, null, 'text', Buffer.from('blob')],
          type: QueryTypes.SELECT,
        });

        expect(rows).to.deep.equal([{ a: 1, b: 0, c: null, d: 'text', e: Buffer.from('blob') }]);
      });

      it('matches array parameters by their number', async () => {
        const rows = await sequelize.query('SELECT $1 AS a, $2 AS b, $1 AS c', {
          bind: ['first', 'second'],
          type: QueryTypes.SELECT,
        });

        expect(rows).to.deep.equal([{ a: 'first', b: 'second', c: 'first' }]);
      });
    });

    if (sequelize.dialect.supports.dataTypes.BIGINT) {
      it('returns unsafe integers as strings', async () => {
        const rows = await sequelize.query('SELECT 9007199254740991 AS safe, $value AS unsafe', {
          bind: { value: 9_007_199_254_740_993n },
          type: QueryTypes.SELECT,
        });

        expect(rows).to.deep.equal([{ safe: 9_007_199_254_740_991, unsafe: '9007199254740993' }]);
      });
    }

    it('returns the number of changes of raw queries', async () => {
      await sequelize.query('CREATE TABLE changes_test (id INTEGER PRIMARY KEY)');
      await sequelize.query('INSERT INTO changes_test (id) VALUES (1), (2), (3)');

      const changes = await sequelize.query('DELETE FROM changes_test WHERE id > 1', {
        type: QueryTypes.DELETE,
      });

      expect(changes).to.equal(2);
    });

    it('waits for a lock held by another connection of the same process', async () => {
      const lockSequelize = await createSingleTransactionalTestSequelizeInstance(sequelize, {
        retry: { max: 1 },
      });
      const User = lockSequelize.define('User', { name: DataTypes.STRING });
      await User.sync({ force: true });

      const transaction = await lockSequelize.startUnmanagedTransaction({
        type: TransactionType.IMMEDIATE,
      });
      await User.create({ name: 'first' }, { transaction });

      const secondUser = User.create({ name: 'second' });
      await delay(100);
      await transaction.commit();
      await secondUser;

      expect(await User.count()).to.equal(2);
    });
  });
}
