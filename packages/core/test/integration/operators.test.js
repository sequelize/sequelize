'use strict';

const chai = require('chai');

const expect = chai.expect;
const Support = require('../support');
const { DataTypes, Op } = require('@sequelize/core');

describe(Support.getTestDialectTeaser('Operators'), () => {
  describe('null-safe comparison', () => {
    it('compares NULL as a value', async function () {
      const Item = this.sequelize.define('Item', { quantity: DataTypes.INTEGER });
      await Item.sync({ force: true });
      await Item.bulkCreate([{ quantity: 1 }, { quantity: 2 }, { quantity: null }]);

      const count = (operator, value) => Item.count({ where: { quantity: { [operator]: value } } });

      expect(await count(Op.isDistinctFrom, 1)).to.equal(2);
      expect(await count(Op.isNotDistinctFrom, 1)).to.equal(1);
      expect(await count(Op.isDistinctFrom, null)).to.equal(2);
      expect(await count(Op.isNotDistinctFrom, null)).to.equal(1);
    });
  });

  describe('REGEXP', () => {
    beforeEach(async function () {
      this.User = this.sequelize.define(
        'user',
        {
          id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            primaryKey: true,
            autoIncrement: true,
            field: 'userId',
          },
          name: {
            type: DataTypes.STRING,
            field: 'full_name',
          },
        },
        {
          tableName: 'users',
          timestamps: false,
        },
      );

      await this.sequelize.queryInterface.createTable('users', {
        userId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          primaryKey: true,
          autoIncrement: true,
        },
        full_name: {
          type: DataTypes.STRING,
        },
      });
    });

    if (Support.sequelize.dialect.supports.REGEXP) {
      describe('case sensitive', () => {
        it('should work with a regexp where', async function () {
          await this.User.create({ name: 'Foobar' });
          const user = await this.User.findOne({
            where: {
              name: { [Op.regexp]: '^Foo' },
            },
          });
          expect(user).to.be.ok;
        });

        it('should work with a not regexp where', async function () {
          await this.User.create({ name: 'Foobar' });
          const user = await this.User.findOne({
            where: {
              name: { [Op.notRegexp]: '^Foo' },
            },
          });
          expect(user).to.not.be.ok;
        });

        it('should properly escape regular expressions', async function () {
          await this.User.bulkCreate([{ name: 'John' }, { name: 'Bob' }]);
          await this.User.findAll({
            where: {
              name: { [Op.notRegexp]: "Bob'; drop table users --" },
            },
          });
          await this.User.findAll({
            where: {
              name: { [Op.regexp]: "Bob'; drop table users --" },
            },
          });
          expect(await this.User.findAll()).to.have.length(2);
        });
      });
    }

    if (Support.sequelize.dialect.supports.IREGEXP) {
      describe('case insensitive', () => {
        it('should work with a case-insensitive regexp where', async function () {
          await this.User.create({ name: 'Foobar' });
          const user = await this.User.findOne({
            where: {
              name: { [Op.iRegexp]: '^foo' },
            },
          });
          expect(user).to.be.ok;
        });

        it('should work with a case-insensitive not regexp where', async function () {
          await this.User.create({ name: 'Foobar' });
          const user = await this.User.findOne({
            where: {
              name: { [Op.notIRegexp]: '^foo' },
            },
          });
          expect(user).to.not.be.ok;
        });

        it('should properly escape regular expressions', async function () {
          await this.User.bulkCreate([{ name: 'John' }, { name: 'Bob' }]);
          await this.User.findAll({
            where: {
              name: { [Op.iRegexp]: "Bob'; drop table users --" },
            },
          });
          await this.User.findAll({
            where: {
              name: { [Op.notIRegexp]: "Bob'; drop table users --" },
            },
          });
          expect(await this.User.findAll()).to.have.length(2);
        });
      });
    }
  });
});
