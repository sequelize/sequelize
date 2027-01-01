import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { createSequelizeInstance, sequelize } from '../../support.js';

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

  it('runs model-level custom validators only once when no hook can change values', async () => {
    // Other test files register global hooks on the shared instance, so use one that has none.
    const hooklessSequelize = createSequelizeInstance();
    const modelValidator = sinon.spy();
    const User = hooklessSequelize.define(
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
    sinon.stub(hooklessSequelize, 'queryRaw').resolves([instance, 1] as any);

    await instance.update({ name: 'jane' });

    expect(modelValidator).to.have.been.calledOnce;
  });

  it('re-validates when an afterValidate hook changes values', async () => {
    const User = sequelize.define(
      'User',
      {
        name: { type: DataTypes.STRING },
      },
      {
        hooks: {
          afterValidate(instance) {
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

  it('re-validates when a beforeUpdate hook changes values and removes itself', async () => {
    // Other test files register global hooks on the shared instance, so use one that has none.
    const hooklessSequelize = createSequelizeInstance();
    const User = hooklessSequelize.define(
      'User',
      {
        name: { type: DataTypes.STRING },
      },
      {
        validate: {
          nameIsNotEmpty() {
            if (!this.name) {
              throw new Error('name must not be empty');
            }
          },
        },
      },
    );
    const removeListener: () => void = User.hooks.addListener('beforeUpdate', instance => {
      instance.set('name', '');
      removeListener();
    });
    const instance = User.build({ id: 1, name: 'john' }, { isNewRecord: false });

    await expect(instance.update({ name: 'jane' })).to.be.rejectedWith('name must not be empty');
  });

  it('re-validates when a beforeUpdate hook added by a beforeValidate hook changes values', async () => {
    // Other test files register global hooks on the shared instance, so use one that has none.
    const hooklessSequelize = createSequelizeInstance();
    const User = hooklessSequelize.define(
      'User',
      {
        name: { type: DataTypes.STRING },
      },
      {
        validate: {
          nameIsNotEmpty() {
            if (!this.name) {
              throw new Error('name must not be empty');
            }
          },
        },
      },
    );
    User.hooks.addListener('beforeValidate', () => {
      User.hooks.addListener('beforeUpdate', instance => {
        instance.set('name', '');
      });
    });
    const instance = User.build({ id: 1, name: 'john' }, { isNewRecord: false });

    await expect(instance.update({ name: 'jane' })).to.be.rejectedWith('name must not be empty');
  });

  if (sequelize.dialect.supports.dataTypes.JSON) {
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
  }

  it('re-validates when a beforeUpdate hook mutates a DATE value in place', async () => {
    const User = sequelize.define(
      'User',
      {
        name: { type: DataTypes.STRING },
        birthday: { type: DataTypes.DATE },
      },
      {
        hooks: {
          beforeUpdate(instance) {
            instance.getDataValue('birthday').setUTCFullYear(1999);
            instance.changed('birthday', true);
          },
        },
        validate: {
          birthdayIsNotBefore2020() {
            if (this.birthday && this.birthday.getUTCFullYear() < 2020) {
              throw new Error('birthday must not be before 2020');
            }
          },
        },
      },
    );
    const instance = User.build(
      { id: 1, name: 'john', birthday: new Date('2024-01-01T00:00:00.000Z') },
      { isNewRecord: false, raw: true },
    );

    await expect(
      instance.update({ birthday: new Date('2025-01-01T00:00:00.000Z') }),
    ).to.be.rejectedWith('birthday must not be before 2020');
  });

  it('does not validate again when a beforeUpdate hook disables validation', async () => {
    const modelValidator = sinon.spy();
    const User = sequelize.define(
      'User',
      { name: DataTypes.STRING },
      {
        hooks: {
          beforeUpdate(_instance, options) {
            options.validate = false;
          },
        },
        validate: { modelValidator },
      },
    );
    const instance = User.build({ id: 1, name: 'john' }, { isNewRecord: false });
    sinon.stub(sequelize, 'queryRaw').resolves([instance, 1] as any);

    await instance.update({ name: 'jane' });

    expect(modelValidator).to.have.been.calledOnce;
  });

  it('validates the changes of a beforeUpdate hook that enables validation', async () => {
    const User = sequelize.define(
      'User',
      { name: DataTypes.STRING },
      {
        hooks: {
          beforeUpdate(instance, options) {
            options.validate = true;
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
    sinon.stub(sequelize, 'queryRaw').resolves([instance, 1] as any);

    await expect(instance.update({ name: 'jane' }, { validate: false })).to.be.rejectedWith(
      'name must not be empty',
    );
  });
});
