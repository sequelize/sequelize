import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { expectsql, sequelize } from '../../support.js';

describe('Model#save', () => {
  afterEach(() => {
    sinon.restore();
  });

  it('is not allowed if the instance does not have a primary key defined', async () => {
    const User = sequelize.define('User', {});
    const instance = User.build({}, { isNewRecord: false });

    await expect(instance.save()).to.be.rejectedWith(
      'You attempted to save an instance with no primary key, this is not allowed since it would result in a global update',
    );
  });

  it('should allow saves even if options are not given', async () => {
    // The typings of queryRaw don't cover the instance being returned when "instance" is set
    sinon.stub(sequelize, 'queryRaw').resolves([
      {
        _previousDataValues: {},
        dataValues: { id: 1 },
      },
      1,
    ] as any);

    const User = sequelize.define('User', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
    });

    const instance = User.build({});
    await expect(instance.save()).to.be.fulfilled;
  });

  it('increments the version in the database if the version of the instance is unknown', async () => {
    const stub = sinon
      .stub(sequelize, 'queryRaw')
      .callsFake(async (_sql: any, options: any) => [options.instance, 1] as any);

    const VersionedUser = sequelize.define(
      'VersionedUser',
      { name: DataTypes.STRING },
      { version: true, timestamps: false },
    );

    const instance = VersionedUser.build({ id: 1 }, { isNewRecord: false });
    instance.set('name', 'Zoe');
    await instance.save({ fields: ['name'] });

    expect(stub.callCount).to.equal(1);
    const [query, options] = stub.firstCall.args;
    expectsql(
      { query, bind: options?.bind as Record<string, unknown> },
      {
        query: {
          default:
            'UPDATE [VersionedUsers] SET [name]=$sequelize_1,[version]=[version] + 1 WHERE [id] = $sequelize_2',
          db2: 'SELECT * FROM FINAL TABLE (UPDATE "VersionedUsers" SET "name"=$sequelize_1,"version"="version" + 1 WHERE "id" = $sequelize_2);',
        },
        bind: { default: { sequelize_1: 'Zoe', sequelize_2: 1 } },
      },
    );
    expect(instance.get()).to.deep.equal({ id: 1, name: 'Zoe' });
  });
});
