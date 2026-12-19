'use strict';

const chai = require('chai');

const expect = chai.expect;
const Support = require('../support');
const {
  InstanceValidator,
} = require('@sequelize/core/_non-semver-use-at-your-own-risk_/instance-validator.js');
const sinon = require('sinon');
const { DataTypes, ValidationError: SequelizeValidationError } = require('@sequelize/core');

describe(Support.getTestDialectTeaser('InstanceValidator'), () => {
  beforeEach(function () {
    this.User = Support.sequelize.define('user', {
      fails: {
        type: DataTypes.BOOLEAN,
        validate: {
          isNotTrue(value) {
            if (value) {
              throw new Error('Manual model validation failure');
            }
          },
        },
      },
    });
  });

  it('configures itself to run hooks by default', () => {
    const instanceValidator = new InstanceValidator();
    expect(instanceValidator.options.hooks).to.equal(true);
  });

  describe('validate', () => {
    it('runs the validation sequence and hooks when the hooks option is true', function () {
      const instanceValidator = new InstanceValidator(this.User.build(), { hooks: true });
      const _validate = sinon.spy(instanceValidator, '_validate');
      const _validateAndRunHooks = sinon.spy(instanceValidator, '_validateAndRunHooks');

      instanceValidator.validate();

      expect(_validateAndRunHooks).to.have.been.calledOnce;
      expect(_validate).to.not.have.been.called;
    });

    it('runs the validation sequence but skips hooks if the hooks option is false', function () {
      const instanceValidator = new InstanceValidator(this.User.build(), { hooks: false });
      const _validate = sinon.spy(instanceValidator, '_validate');
      const _validateAndRunHooks = sinon.spy(instanceValidator, '_validateAndRunHooks');

      instanceValidator.validate();

      expect(_validate).to.have.been.calledOnce;
      expect(_validateAndRunHooks).to.not.have.been.called;
    });

    it('fulfills when validation is successful', async function () {
      const instanceValidator = new InstanceValidator(this.User.build());
      const result = instanceValidator.validate();

      await expect(result).to.be.fulfilled;
    });

    it('rejects with a validation error when validation fails', async function () {
      const instanceValidator = new InstanceValidator(this.User.build({ fails: true }));
      const result = instanceValidator.validate();

      await expect(result).to.be.rejectedWith(SequelizeValidationError);
    });

    it('has a useful default error message for not null validation failures', async () => {
      const User = Support.sequelize.define('user', {
        name: {
          type: DataTypes.STRING,
          allowNull: false,
        },
      });

      const instanceValidator = new InstanceValidator(User.build());
      const result = instanceValidator.validate();

      await expect(result).to.be.rejectedWith(
        SequelizeValidationError,
        /user\.name cannot be null/,
      );
    });
  });

  describe('notNull violation message', () => {
    async function getNotNullMessage(validate) {
      const User = Support.sequelize.define('user', {
        name: {
          type: DataTypes.STRING,
          allowNull: false,
          validate,
        },
      });

      const error = await expect(new InstanceValidator(User.build()).validate()).to.be.rejectedWith(
        SequelizeValidationError,
      );
      expect(error.errors).to.have.length(1);
      expect(error.errors[0].type).to.equal('notNull violation');

      return error.errors[0].message;
    }

    it('uses the default message when validate has no notNull entry', async () => {
      expect(await getNotNullMessage({ len: [1, 10] })).to.equal('user.name cannot be null');
    });

    it('uses the default message when notNull has no msg', async () => {
      expect(await getNotNullMessage({ notNull: true })).to.equal('user.name cannot be null');
    });

    it('uses the custom notNull.msg', async () => {
      expect(await getNotNullMessage({ notNull: { msg: 'Name is required' } })).to.equal(
        'Name is required',
      );
    });

    it('keeps an empty notNull.msg instead of falling back to the default message', async () => {
      expect(await getNotNullMessage({ notNull: { msg: '' } })).to.equal('');
    });
  });

  describe('fields option', () => {
    beforeEach(function () {
      this.Account = Support.sequelize.define('account', {
        name: { type: DataTypes.STRING, allowNull: false },
        email: { type: DataTypes.STRING, allowNull: false },
        nickname: { type: DataTypes.STRING, allowNull: false },
      });
    });

    it('skips every attribute that is not listed in fields, keeping attribute order', function () {
      const instanceValidator = new InstanceValidator(this.Account.build(), {
        fields: ['email', 'name', 'notAnAttribute'],
      });

      expect(instanceValidator.options.skip).to.deep.equal([
        'id',
        'nickname',
        'createdAt',
        'updatedAt',
      ]);
    });

    it('does not compute skip when it is provided', function () {
      const instanceValidator = new InstanceValidator(this.Account.build(), {
        fields: ['email'],
        skip: ['name'],
      });

      expect(instanceValidator.options.skip).to.deep.equal(['name']);
    });

    it('only reports errors for the attributes listed in fields', async function () {
      const error = await expect(
        new InstanceValidator(this.Account.build(), { fields: ['email'] }).validate(),
      ).to.be.rejectedWith(SequelizeValidationError);

      expect(error.errors.map(item => item.path)).to.deep.equal(['email']);
    });
  });

  describe('attribute validators', () => {
    it('validates attributes that have no validate option', async () => {
      const User = Support.sequelize.define('user', {
        name: { type: DataTypes.STRING },
      });

      await expect(new InstanceValidator(User.build({ name: 'abc' })).validate()).to.be.fulfilled;

      // validate() only calls _singleAttrValidate when validate is set, so call it directly
      const validator = new InstanceValidator(User.build({ name: 'abc' }));
      await expect(validator._singleAttrValidate('abc', 'name', true)).to.be.fulfilled;
      expect(validator.errors).to.deep.equal([]);
    });

    it('runs every custom validator, in declaration order', async () => {
      const User = Support.sequelize.define('user', {
        name: {
          type: DataTypes.STRING,
          validate: {
            first() {
              throw new Error('first failed');
            },
            second() {
              throw new Error('second failed');
            },
            last() {
              throw new Error('last failed');
            },
          },
        },
      });

      const error = await expect(
        new InstanceValidator(User.build({ name: 'abc' })).validate(),
      ).to.be.rejectedWith(SequelizeValidationError);

      expect(error.errors.map(item => item.message)).to.deep.equal([
        'first failed',
        'second failed',
        'last failed',
      ]);
    });

    it('still runs custom validators after a skipped built-in one when the value is null', async () => {
      const User = Support.sequelize.define('user', {
        name: {
          type: DataTypes.STRING,
          allowNull: true,
          validate: {
            isInt: true,
            custom() {
              throw new Error('custom failed');
            },
          },
        },
      });

      const error = await expect(
        new InstanceValidator(User.build({ name: null })).validate(),
      ).to.be.rejectedWith(SequelizeValidationError);

      expect(error.errors.map(item => item.message)).to.deep.equal(['custom failed']);
    });
  });

  describe('_validateAndRunHooks', () => {
    beforeEach(function () {
      this.successfulInstanceValidator = new InstanceValidator(this.User.build());
      sinon.stub(this.successfulInstanceValidator, '_validate').resolves();
    });

    it('should run beforeValidate and afterValidate hooks when _validate is successful', async function () {
      const beforeValidate = sinon.spy();
      const afterValidate = sinon.spy();
      this.User.beforeValidate(beforeValidate);
      this.User.afterValidate(afterValidate);

      await expect(this.successfulInstanceValidator._validateAndRunHooks()).to.be.fulfilled;
      expect(beforeValidate).to.have.been.calledOnce;
      expect(afterValidate).to.have.been.calledOnce;
    });

    it('should run beforeValidate hook but not afterValidate hook when _validate is unsuccessful', async function () {
      const failingInstanceValidator = new InstanceValidator(this.User.build());
      sinon.stub(failingInstanceValidator, '_validate').rejects(new Error());
      const beforeValidate = sinon.spy();
      const afterValidate = sinon.spy();
      this.User.beforeValidate(beforeValidate);
      this.User.afterValidate(afterValidate);

      await expect(failingInstanceValidator._validateAndRunHooks()).to.be.rejected;
      expect(beforeValidate).to.have.been.calledOnce;
      expect(afterValidate).to.not.have.been.called;
    });

    it('should emit an error from after hook when afterValidate fails', async function () {
      this.User.afterValidate(() => {
        throw new Error('after validation error');
      });

      await expect(this.successfulInstanceValidator._validateAndRunHooks()).to.be.rejectedWith(
        'after validation error',
      );
    });

    describe('validatedFailed hook', () => {
      it('should call validationFailed hook when validation fails', async function () {
        const failingInstanceValidator = new InstanceValidator(this.User.build());
        sinon.stub(failingInstanceValidator, '_validate').rejects(new Error());
        const validationFailedHook = sinon.spy();
        this.User.validationFailed(validationFailedHook);

        await expect(failingInstanceValidator._validateAndRunHooks()).to.be.rejected;
        expect(validationFailedHook).to.have.been.calledOnce;
      });

      it('should not replace the validation error in validationFailed hook by default', async function () {
        const failingInstanceValidator = new InstanceValidator(this.User.build());
        sinon.stub(failingInstanceValidator, '_validate').rejects(new SequelizeValidationError());
        const validationFailedHook = sinon.stub().resolves();
        this.User.validationFailed(validationFailedHook);

        const err = await expect(failingInstanceValidator._validateAndRunHooks()).to.be.rejected;
        expect(err.name).to.equal('SequelizeValidationError');
      });

      it('should replace the validation error if validationFailed hook creates a new error', async function () {
        const failingInstanceValidator = new InstanceValidator(this.User.build());
        sinon.stub(failingInstanceValidator, '_validate').rejects(new SequelizeValidationError());
        const validationFailedHook = sinon.stub().throws(new Error('validation failed hook error'));
        this.User.validationFailed(validationFailedHook);

        const err = await expect(failingInstanceValidator._validateAndRunHooks()).to.be.rejected;
        expect(err.message).to.equal('validation failed hook error');
      });
    });
  });
});
