import { expect } from 'chai';
import sinon from 'sinon';
import { expectsql, sequelize } from '../../support.js';

const dialectName = sequelize.dialect.name;

describe('QueryInterface#dropTable', () => {
  afterEach(() => {
    sinon.restore();
  });

  it('produces a DROP TABLE query with cascade', async () => {
    if (sequelize.dialect.supports.dropTable.cascade) {
      const stub = sinon.stub(sequelize, 'queryRaw').resolves([] as any);

      await sequelize.queryInterface.dropTable('myTable', { cascade: true });

      // postgres first looks for the triggers of generated columns that read other tables
      expect(stub.callCount).to.eq(dialectName === 'postgres' ? 2 : 1);
      expectsql(stub.lastCall.args[0], {
        default: 'DROP TABLE IF EXISTS [myTable] CASCADE',
        oracle: `BEGIN EXECUTE IMMEDIATE 'DROP TABLE "myTable" CASCADE CONSTRAINTS PURGE'; EXCEPTION WHEN OTHERS THEN IF SQLCODE != -942 THEN RAISE; END IF; END;`,
      });
    } else {
      await expect(
        sequelize.queryInterface.dropTable('myTable', { cascade: true }),
      ).to.be.rejectedWith(
        `The following options are not supported by dropTableQuery in ${dialectName}: cascade`,
      );
    }
  });
});
