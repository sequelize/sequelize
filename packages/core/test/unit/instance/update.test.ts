import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { sequelize } from '../../support.js';

describe('Model#update', () => {
  afterEach(() => {
    sinon.restore();
  });

  it('is not allowed if the primary key is not defined', async () => {
    const User = sequelize.define('User', {
      name: { type: DataTypes.STRING },
    });
    const instance = User.build({}, { isNewRecord: false });

    await expect(instance.update({ name: 'john' })).to.be.rejectedWith(
      'You attempted to save an instance with no primary key, this is not allowed since',
    );
  });

  it('is not allowed if the primary key is not defined and is a newly created record', async () => {
    const User = sequelize.define('User', {
      name: { type: DataTypes.STRING },
    });
    const instance = User.build({}, { isNewRecord: true });

    await expect(instance.update({ name: 'john' })).to.be.rejectedWith(
      'You attempted to update an instance that is not persisted.',
    );
  });

  it('runs model-level custom validators only once when no hook changes values', async () => {
    const modelValidator = sinon.spy();
    const User = sequelize.define(
      'User',
      {
        name: { type: DataTypes.STRING },
      },
      {
        validate: {
          modelValidator,
        },
      },
    );
    const instance = User.build({ id: 1, name: 'john' }, { isNewRecord: false });

    // The typings of queryRaw don't cover the instance being returned when "instance" is set
    sinon.stub(sequelize, 'queryRaw').resolves([instance, 1] as any);

    await instance.update({ name: 'jane' });

    expect(modelValidator).to.have.been.calledOnce;
  });

  it('re-validates when a beforeUpdate hook changes values', async () => {
    const User = sequelize.define(
      'User',
      {
        name: { type: DataTypes.STRING },
      },
      {
        hooks: {
          beforeUpdate(instance) {
            instance.set('name', '');
          },
        },
        validate: {
          nameIsNotEmpty() {
            if (!this.name) {
              throw new Error('name must not be empty');
            }
          },
        },
      },
    );
    const instance = User.build({ id: 1, name: 'john' }, { isNewRecord: false });

    await expect(instance.update({ name: 'jane' })).to.be.rejectedWith('name must not be empty');
  });

    it('re-validates when a beforeUpdate hook mutates a JSON value in place', async () => {
      const User = sequelize.define(
        'User',
        {
          name: { type: DataTypes.STRING },
          payload: { type: DataTypes.JSON },
        },
        {
          hooks: {
            beforeUpdate(instance) {
              instance.getDataValue('payload').age = -1;
              instance.changed('payload', true);
            },
          },
          validate: {
            payloadAgeIsNotNegative() {
              if (this.payload && this.payload.age < 0) {
                throw new Error('payload.age must not be negative');
              }
            },
          },
        },
      );
      const instance = User.build(
        { id: 1, name: 'john', payload: { age: 30 } },
        { isNewRecord: false, raw: true },
      );

      await expect(instance.update({ payload: { age: 31 } })).to.be.rejectedWith(
        'payload.age must not be negative',
      );
    });
  });
