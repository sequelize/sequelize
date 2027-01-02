import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import type { SinonStub } from 'sinon';
import sinon from 'sinon';
import { sequelize } from '../../support.js';

describe('Model.destroy', () => {
  const User = sequelize.define('User', {
    name: DataTypes.STRING,
    secretValue: DataTypes.INTEGER,
  });

  let stubDelete: SinonStub;
  before(() => {
    stubDelete = sinon.stub(sequelize, 'queryRaw').resolves([[], 0]);
  });

  beforeEach(() => {
    stubDelete.resetHistory();
  });

  after(() => {
    stubDelete.restore();
  });

  it('can detect complex objects', async () => {
    class Where {
      secretValue = '1';
    }

    await expect(
      User.destroy({
        // @ts-expect-error -- testing that class instances are rejected
        where: new Where(),
      }),
    ).to.be.rejectedWith('Invalid value received for the "where" option.');
  });

  it('selects the rows of a limited query with individual hooks from the write pool', async () => {
    stubDelete.onFirstCall().resolves([]);
    await User.destroy({ where: { name: 'a' }, limit: 1, individualHooks: true });

    expect(stubDelete.firstCall.args[1]).to.include({ type: 'SELECT', useMaster: true });
  });
});
