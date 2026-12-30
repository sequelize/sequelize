import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { setTimeout } from 'node:timers/promises';
import sinon from 'sinon';
import * as Support from '../support.js';

describe(Support.getTestDialectTeaser('Hooks'), () => {
  beforeEach(async function () {
    this.User = this.sequelize.define('User', {
      username: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      mood: {
        type: DataTypes.ENUM(['happy', 'sad', 'neutral']),
      },
    });
    await this.sequelize.sync({ force: true });
  });

  describe('#create', () => {
    describe('on success', () => {
      it('should run hooks', async function () {
        const beforeHook = sinon.spy();
        const afterHook = sinon.spy();
        const beforeSave = sinon.spy();
        const afterSave = sinon.spy();

        this.User.beforeCreate(beforeHook);
        this.User.afterCreate(afterHook);
        this.User.beforeSave(beforeSave);
        this.User.afterSave(afterSave);

        await this.User.create({ username: 'Toni', mood: 'happy' });
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).to.have.been.calledOnce;
        expect(beforeSave).to.have.been.calledOnce;
        expect(afterSave).to.have.been.calledOnce;
      });
    });

    describe('on error', () => {
      it('should return an error from before', async function () {
        const beforeHook = sinon.spy();
        const beforeSave = sinon.spy();
        const afterHook = sinon.spy();
        const afterSave = sinon.spy();

        this.User.beforeCreate(() => {
          beforeHook();
          throw new Error('Whoops!');
        });
        this.User.afterCreate(afterHook);
        this.User.beforeSave(beforeSave);
        this.User.afterSave(afterSave);

        await expect(this.User.create({ username: 'Toni', mood: 'happy' })).to.be.rejected;
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).not.to.have.been.called;
        expect(beforeSave).not.to.have.been.called;
        expect(afterSave).not.to.have.been.called;
      });

      it('should return an error from after', async function () {
        const beforeHook = sinon.spy();
        const beforeSave = sinon.spy();
        const afterHook = sinon.spy();
        const afterSave = sinon.spy();

        this.User.beforeCreate(beforeHook);
        this.User.afterCreate(() => {
          afterHook();
          throw new Error('Whoops!');
        });
        this.User.beforeSave(beforeSave);
        this.User.afterSave(afterSave);

        await expect(this.User.create({ username: 'Toni', mood: 'happy' })).to.be.rejected;
        expect(beforeHook).to.have.been.calledOnce;
        expect(afterHook).to.have.been.calledOnce;
        expect(beforeSave).to.have.been.calledOnce;
        expect(afterSave).not.to.have.been.called;
      });
    });

    it('should not trigger hooks on parent when using N:M association setters', async function () {
      const A = this.sequelize.define('A', {
        name: DataTypes.STRING,
      });
      const B = this.sequelize.define('B', {
        name: DataTypes.STRING,
      });

      let hookCalled = 0;

      A.addHook('afterCreate', async () => {
        hookCalled++;
      });

      B.belongsToMany(A, { through: 'a_b' });
      A.belongsToMany(B, { through: 'a_b' });

      await this.sequelize.sync({ force: true });

      const [a, b] = await Promise.all([A.create({ name: 'a' }), B.create({ name: 'b' })]);

      await a.addB(b);
      expect(hookCalled).to.equal(1);
    });

    describe('preserves changes to instance', () => {
      it('beforeValidate', async function () {
        let hookCalled = 0;

        this.User.beforeValidate((user: any) => {
          user.mood = 'happy';
          hookCalled++;
        });

        const user = await this.User.create({ mood: 'sad', username: 'leafninja' });
        expect(user.mood).to.equal('happy');
        expect(user.username).to.equal('leafninja');
        expect(hookCalled).to.equal(1);
      });

      it('afterValidate', async function () {
        let hookCalled = 0;

        this.User.afterValidate((user: any) => {
          user.mood = 'neutral';
          hookCalled++;
        });

        const user = await this.User.create({ mood: 'sad', username: 'fireninja' });
        expect(user.mood).to.equal('neutral');
        expect(user.username).to.equal('fireninja');
        expect(hookCalled).to.equal(1);
      });

      it('beforeCreate', async function () {
        let hookCalled = 0;

        this.User.beforeCreate((user: any) => {
          user.mood = 'happy';
          hookCalled++;
        });

        const user = await this.User.create({ username: 'akira' });
        expect(user.mood).to.equal('happy');
        expect(user.username).to.equal('akira');
        expect(hookCalled).to.equal(1);
      });

      for (const hook of ['beforeValidate', 'afterValidate', 'beforeCreate', 'beforeSave']) {
        it(`${hook} (primary key)`, async function () {
          const Country = this.sequelize.define('Country', {
            code: { type: DataTypes.STRING(10), primaryKey: true },
          });
          await Country.sync({ force: true });

          Country.hooks.addListener(hook, (country: any) => {
            country.code = country.code.toLowerCase();
          });

          const country = await Country.create({ code: 'BE' });
          expect(country.code).to.equal('be');

          const foundCountry = await Country.findOne({ rejectOnEmpty: true });
          expect(foundCountry.code).to.equal('be');
        });

        if (hook === 'beforeCreate') {
          continue;
        }

        it(`${hook} (primary key of a persisted instance)`, async function () {
          const Country = this.sequelize.define('Country', {
            code: { type: DataTypes.STRING(10), primaryKey: true },
            name: DataTypes.STRING,
          });
          await Country.sync({ force: true });
          const country = await Country.create({ code: 'BE', name: 'Belgium' });

          const listener = sinon.spy((instance: any) => {
            instance.code = instance.code.toLowerCase();
          });
          Country.hooks.addListener(hook, listener);

          await country.update({ name: 'Belgique' });
          expect(listener).to.have.been.called;
          expect(country.code).to.equal('BE');

          const foundCountry = await Country.findOne({ rejectOnEmpty: true });
          expect(foundCountry.code).to.equal('BE');
          expect(foundCountry.name).to.equal('Belgique');
        });
      }

      it('can replace the primary key after a nested validation', async function () {
        const Country = this.sequelize.define('Country', {
          code: { type: DataTypes.STRING(10), primaryKey: true },
        });
        await Country.sync({ force: true });

        Country.hooks.addListener('beforeCreate', async (country: any) => {
          await country.validate();
          country.code = 'be';
        });

        const country = await Country.create({ code: 'BE' });
        expect(country.code).to.equal('be');
      });

      it('does not let nested validations replace the primary key', async function () {
        const replaceCode = sinon.spy((country: any) => {
          country.code = 'xx';
        });
        const Country = this.sequelize.define(
          'Country',
          { code: { type: DataTypes.STRING(10), primaryKey: true } },
          {
            validate: {
              fail(this: any) {
                replaceCode(this);
                throw new Error('invalid');
              },
            },
          },
        );
        await Country.sync({ force: true });

        Country.hooks.addListener('validationFailed', replaceCode);
        Country.hooks.addListener('beforeCreate', async (country: any) => {
          await expect(country.validate()).to.be.rejectedWith('invalid');
          await expect(country.validate({ hooks: false })).to.be.rejectedWith('invalid');
        });

        const country: any = await Country.create({ code: 'BE' }, { validate: false });
        expect(replaceCode).to.have.been.calledThrice;
        expect(country.code).to.equal('BE');
      });

      it('can replace the primary key while a nested validation is running', async function () {
        const Country = this.sequelize.define('Country', {
          code: { type: DataTypes.STRING(10), primaryKey: true },
        });
        await Country.sync({ force: true });

        Country.hooks.addListener('beforeCreate', async (country: any) => {
          const validation = country.validate({ hooks: false });
          country.code = 'be';
          await validation;
        });

        const country = await Country.create({ code: 'BE' });
        expect(country.code).to.equal('be');
      });

      it('does not let the validators of overlapping validations replace the primary key', async function () {
        const delays = [0, 50];
        const Country = this.sequelize.define(
          'Country',
          { code: { type: DataTypes.STRING(10), primaryKey: true } },
          {
            validate: {
              async replaceCode(this: any) {
                await setTimeout(delays.shift());
                this.code = 'xx';
              },
            },
          },
        );
        await Country.sync({ force: true });

        Country.hooks.addListener('beforeCreate', async (country: any) => {
          await Promise.all([
            country.validate({ hooks: false }),
            country.validate({ hooks: false }),
          ]);
        });

        const country = await Country.create({ code: 'BE' }, { validate: false });
        expect(delays).to.deep.equal([]);
        expect(country.code).to.equal('BE');
      });

      it('does not let pending validators of a failed validation replace the primary key', async function () {
        const replaceCode = sinon.spy();
        const Country = this.sequelize.define(
          'Country',
          {
            code: { type: DataTypes.STRING(10), primaryKey: true },
            name: DataTypes.STRING,
          },
          {
            validate: {
              async replaceCode(this: any) {
                await setTimeout(20);
                this.code = 'xx';
                replaceCode();
              },
            },
          },
        );
        await Country.sync({ force: true });

        Country.hooks.addListener('beforeCreate', async (country: any) => {
          const { type } = Country.modelDefinition.attributes.get('name')!;
          const validateType = sinon.stub(type, 'validate').throws(new Error('invalid'));
          try {
            await expect(country.validate({ hooks: false })).to.be.rejectedWith(
              'Validation encountered an unexpected error',
            );
          } finally {
            validateType.restore();
          }

          await setTimeout(50);
        });

        const country = await Country.create({ code: 'BE', name: 'Belgium' }, { validate: false });
        expect(replaceCode).to.have.been.calledOnce;
        expect(country.code).to.equal('BE');
      });

      for (const isRejected of [false, true]) {
        it(`does not let a hook replace the primary key after it ${isRejected ? 'was rejected' : 'finished'}`, async function () {
          const Country = this.sequelize.define('Country', {
            code: { type: DataTypes.STRING(10), primaryKey: true },
          });

          let pending: Promise<void> | undefined;
          Country.hooks.addListener('beforeValidate', (country: any) => {
            pending = setTimeout(20).then(() => {
              country.code = 'be';
            });

            if (isRejected) {
              throw new Error('invalid');
            }
          });

          const country = Country.build({ code: 'BE' });
          await (isRejected
            ? expect(country.validate()).to.be.rejectedWith('invalid')
            : country.validate());
          await pending;

          expect(country.code).to.equal('BE');
        });
      }

      it('can replace the primary key in the validation hooks of bulkCreate', async function () {
        const Country = this.sequelize.define('Country', {
          code: { type: DataTypes.STRING(10), primaryKey: true },
        });
        await Country.sync({ force: true });

        Country.hooks.addListener('beforeValidate', (country: any) => {
          country.code = country.code.toLowerCase();
        });

        await Country.bulkCreate([{ code: 'BE' }], { validate: true, individualHooks: true });

        const foundCountry = await Country.findOne({ rejectOnEmpty: true });
        expect(foundCountry.code).to.equal('be');
      });

      it('cannot replace the primary key if the instance was saved in the meantime', async function () {
        const Country = this.sequelize.define('Country', {
          code: { type: DataTypes.STRING(10), primaryKey: true },
        });
        await Country.sync({ force: true });

        const country = Country.build({ code: 'BE' });
        Country.hooks.addListener('beforeValidate', async (instance: any) => {
          await instance.save({ hooks: false, validate: false });
          instance.code = 'be';
        });

        await country.validate();
        expect(country.code).to.equal('BE');
      });

      for (const hooks of [true, false]) {
        it(`does not let validators replace the primary key (hooks: ${hooks})`, async function () {
          const Country = this.sequelize.define(
            'Country',
            { code: { type: DataTypes.STRING(10), primaryKey: true } },
            {
              validate: {
                replaceCode(this: any) {
                  this.code = 'be';
                },
              },
            },
          );
          await Country.sync({ force: true });

          const country = await Country.create({ code: 'BE' }, { hooks });
          expect(country.code).to.equal('BE');
        });
      }

      it('beforeSave', async function () {
        let hookCalled = 0;

        this.User.beforeSave((user: any) => {
          user.mood = 'happy';
          hookCalled++;
        });

        const user = await this.User.create({ username: 'akira' });
        expect(user.mood).to.equal('happy');
        expect(user.username).to.equal('akira');
        expect(hookCalled).to.equal(1);
      });

      it('beforeSave with beforeCreate', async function () {
        let hookCalled = 0;

        this.User.beforeCreate((user: any) => {
          user.mood = 'sad';
          hookCalled++;
        });

        this.User.beforeSave((user: any) => {
          user.mood = 'happy';
          hookCalled++;
        });

        const user = await this.User.create({ username: 'akira' });
        expect(user.mood).to.equal('happy');
        expect(user.username).to.equal('akira');
        expect(hookCalled).to.equal(2);
      });
    });
  });
});
