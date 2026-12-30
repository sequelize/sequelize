import { DataTypes, Op } from '@sequelize/core';
import { expect } from 'chai';
import * as Support from '../../support.js';

describe(Support.getTestDialectTeaser('Model'), () => {
  describe('scope', () => {
    describe('aggregate', () => {
      beforeEach(async function () {
        this.Child = this.sequelize.define('Child', {
          priority: DataTypes.INTEGER,
          other_value: DataTypes.INTEGER,
        });
        this.ScopeMe = this.sequelize.define(
          'ScopeMe',
          {
            username: DataTypes.STRING,
            email: DataTypes.STRING,
            access_level: DataTypes.INTEGER,
            other_value: DataTypes.INTEGER,
          },
          {
            defaultScope: {
              where: {
                access_level: {
                  [Op.gte]: 5,
                },
              },
            },
            scopes: {
              lowAccess: {
                where: {
                  access_level: {
                    [Op.lte]: 5,
                  },
                },
              },
              withOrder: {
                order: ['username'],
              },
              withLimit: {
                order: ['id'],
                limit: 1,
                offset: 1,
              },
              withInclude: {
                include: [
                  {
                    model: this.Child,
                    where: {
                      priority: 1,
                    },
                  },
                ],
              },
            },
          },
        );
        this.Child.belongsTo(this.ScopeMe);
        this.ScopeMe.hasMany(this.Child);

        await this.sequelize.sync({ force: true });
        const records0 = [
          { username: 'tony', email: 'tony@sequelizejs.com', access_level: 3, other_value: 7 },
          { username: 'tobi', email: 'tobi@fakeemail.com', access_level: 10, other_value: 11 },
          { username: 'dan', email: 'dan@sequelizejs.com', access_level: 5, other_value: 10 },
          { username: 'fred', email: 'fred@foobar.com', access_level: 3, other_value: 7 },
        ];
        await this.ScopeMe.bulkCreate(records0);
        const records = await this.ScopeMe.findAll({ order: ['id'] });

        await Promise.all([
          records[0].createChild({
            priority: 1,
          }),
          records[1].createChild({
            priority: 2,
          }),
        ]);
      });

      it('should apply defaultScope', async function () {
        await expect(this.ScopeMe.aggregate('*', 'count')).to.eventually.equal(2);
      });

      it('should be able to override default scope', async function () {
        await expect(
          this.ScopeMe.aggregate('*', 'count', { where: { access_level: { [Op.gt]: 5 } } }),
        ).to.eventually.equal(1);
      });

      it('returns null when calling sum on an empty result set', async function () {
        await expect(
          this.ScopeMe.aggregate('access_level', 'sum', {
            where: { access_level: { [Op.gt]: 42 } },
          }),
        ).to.eventually.equal(null);
      });

      it('returns null when calling min on an empty result set', async function () {
        await expect(
          this.ScopeMe.aggregate('access_level', 'min', {
            where: { access_level: { [Op.gt]: 42 } },
          }),
        ).to.eventually.equal(null);
      });

      it('returns null when calling max on an empty result set', async function () {
        await expect(
          this.ScopeMe.aggregate('access_level', 'max', {
            where: { access_level: { [Op.gt]: 42 } },
          }),
        ).to.eventually.equal(null);
      });

      it('should be able to unscope', async function () {
        await expect(this.ScopeMe.withoutScope().aggregate('*', 'count')).to.eventually.equal(4);
      });

      it('should be able to apply other scopes', async function () {
        await expect(
          this.ScopeMe.withScope('lowAccess').aggregate('*', 'count'),
        ).to.eventually.equal(3);
      });

      it('should be able to merge scopes with where', async function () {
        await expect(
          this.ScopeMe.withScope('lowAccess').aggregate('*', 'count', {
            where: { username: 'dan' },
          }),
        ).to.eventually.equal(1);
      });

      it('should be able to use where on include', async function () {
        await expect(
          this.ScopeMe.withScope('withInclude').aggregate('ScopeMe.id', 'count', {
            plain: true,
            dataType: new DataTypes.INTEGER(),
            includeIgnoreAttributes: false,
            limit: null,
            offset: null,
            order: null,
            attributes: [],
          }),
        ).to.eventually.equal(1);
      });

      it('ignores the attributes of the models included by a scope', async function () {
        const ScopeMe = this.ScopeMe.withScope('withInclude');

        expect(await ScopeMe.sum('access_level')).to.equal(10);
        expect(await ScopeMe.min('access_level')).to.equal(10);
        expect(await ScopeMe.max('access_level')).to.equal(10);
      });

      it('aggregates the attribute of the model when a model included by a scope has the same attribute', async function () {
        const ScopeMe = this.ScopeMe.withScope('withInclude');

        expect(await ScopeMe.sum('other_value')).to.equal(11);
        expect(await ScopeMe.count({ col: 'other_value', distinct: true })).to.equal(1);
      });

      it('ignores the order of the scope', async function () {
        expect(await this.ScopeMe.withScope('withOrder').sum('access_level')).to.equal(21);
      });

      it('ignores the limit and offset of the scope', async function () {
        expect(await this.ScopeMe.withScope('withLimit').sum('access_level')).to.equal(21);
      });

      it('supports ordering the groups', async function () {
        const result = await this.ScopeMe.withScope('withOrder').sum('other_value', {
          attributes: ['access_level'],
          group: ['access_level'],
          order: [['access_level', 'DESC']],
          plain: false,
        });

        expect(result.map((row: any) => [row.access_level, Number(row.sum)])).to.deep.equal([
          [10, 11],
          [5, 10],
          [3, 14],
        ]);
      });

      if (Support.sequelize.dialect.supports.schemas) {
        it('aggregate with schema', async function () {
          this.Hero = this.sequelize.define(
            'Hero',
            {
              codename: DataTypes.STRING,
            },
            { schema: 'heroschema' },
          );
          await this.sequelize.createSchema('heroschema');
          await this.sequelize.sync({ force: true });
          const records = [{ codename: 'hulk' }, { codename: 'rantanplan' }];
          await this.Hero.bulkCreate(records);

          await expect(
            this.Hero.withoutScope().aggregate('*', 'count', { schema: 'heroschema' }),
          ).to.eventually.equal(2);
        });
      }
    });
  });
});
