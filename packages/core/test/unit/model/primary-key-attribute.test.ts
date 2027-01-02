import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../../support.js';

describe('Model.primaryKeyAttribute', () => {
  afterEach(() => {
    sinon.restore();
  });

  it('returns the default primary key', () => {
    const User = sequelize.define('PrimaryKeyAttributeUser', { name: DataTypes.STRING });

    expect(User.primaryKeyAttribute).to.equal('id');
  });

  it('returns a custom primary key', () => {
    const User = sequelize.define('PrimaryKeyAttributeCustom', {
      uuid: { type: DataTypes.UUID, primaryKey: true },
      name: DataTypes.STRING,
    });

    expect(User.primaryKeyAttribute).to.equal('uuid');
    expect(User.primaryKeyField).to.equal('uuid');
  });

  it('returns the first attribute of a composite primary key', () => {
    const User = sequelize.define('PrimaryKeyAttributeComposite', {
      tenantId: { type: DataTypes.INTEGER, primaryKey: true },
      userId: { type: DataTypes.INTEGER, primaryKey: true },
    });

    expect(User.primaryKeyAttribute).to.equal(User.primaryKeyAttributes[0]);
    expect(User.primaryKeyAttribute).to.equal('tenantId');
  });

  it('returns null when the model has no primary key', () => {
    const User = sequelize.define(
      'PrimaryKeyAttributeNone',
      { name: DataTypes.STRING },
      { noPrimaryKey: true },
    );

    expect(User.primaryKeyAttribute).to.equal(null);
    expect(User.primaryKeyField).to.equal(null);
  });

  it('does not copy the primary key attribute names', () => {
    const User = sequelize.define('PrimaryKeyAttributeNoCopy', { name: DataTypes.STRING });
    const primaryKeyAttributes = sinon.spy(User, 'primaryKeyAttributes', ['get']);

    expect(User.primaryKeyAttribute).to.equal('id');
    expect(primaryKeyAttributes.get.called).to.equal(false);
  });
});
