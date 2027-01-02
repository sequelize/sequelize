import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { runInNewContext } from 'node:vm';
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

  it('rejects an empty where object from another realm instead of deleting every row', async () => {
    await expect(User.destroy({ where: runInNewContext('({})') })).to.be.rejectedWith(
      'Invalid value received for the "where" option.',
    );
    expect(stubDelete).not.to.have.been.called;
  });
});
