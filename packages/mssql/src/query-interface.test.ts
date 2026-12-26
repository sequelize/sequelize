import { Sequelize } from '@sequelize/core';
import { MsSqlDialect } from '@sequelize/mssql';
import { expect } from 'chai';
import sinon from 'sinon';

describe('MsSqlQueryInterface#removeColumn', () => {
  const sequelize = new Sequelize({ dialect: MsSqlDialect });
  const queryInterface = sequelize.queryInterface;
  const table = { schema: 'archive', tableName: 'tasks' };

  beforeEach(() => {
    const constraint = {
      constraintSchema: table.schema,
      tableSchema: table.schema,
      tableName: table.tableName,
      columnNames: ['status'],
    };
    sinon.stub(queryInterface, 'showConstraints').resolves([
      { ...constraint, constraintName: 'CK]status', constraintType: 'CHECK' },
      { ...constraint, constraintName: 'DF_status', constraintType: 'DEFAULT' },
      { ...constraint, constraintName: 'UQ_status', constraintType: 'UNIQUE' },
    ]);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('does not drop the ENUM check separately when dropping the column fails', async () => {
    const error = new Error('An index depends on the column');
    const queryRaw = sinon.stub(sequelize, 'queryRaw').callsFake(async sql => {
      if (sql.includes('COLUMN')) {
        throw error;
      }

      return [[], 0];
    });

    const rejection = await queryInterface
      .removeColumn(table, 'status')
      .catch((caughtError: unknown) => caughtError);
    expect(rejection).to.equal(error);
    expect(queryRaw.getCalls().map(call => call.args[0])).to.deep.equal([
      'ALTER TABLE [archive].[tasks] DROP CONSTRAINT [CK]]status], CONSTRAINT [DF_status], COLUMN [status]',
    ]);
  });

  it('applies IF EXISTS to each constraint and the column', async () => {
    const queryRaw = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);

    await queryInterface.removeColumn(table, 'status', { ifExists: true });

    expect(queryRaw.getCalls().map(call => call.args[0])).to.deep.equal([
      'ALTER TABLE [archive].[tasks] DROP CONSTRAINT IF EXISTS [CK]]status], CONSTRAINT IF EXISTS [DF_status], COLUMN IF EXISTS [status]',
    ]);
  });
});
