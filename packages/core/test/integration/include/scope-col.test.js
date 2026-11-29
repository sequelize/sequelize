'use strict';

const chai = require('chai');

const expect = chai.expect;
const Support = require('../support');
const { DataTypes, Op, sql } = require('@sequelize/core');

describe(Support.getTestDialectTeaser('Include'), () => {
  describe('column references to the scope owner in the "on" of a scope include', () => {
    function defineModels(sequelize, on) {
      const Foo = sequelize.define(
        'foo',
        {
          name: { type: DataTypes.STRING, primaryKey: true },
          name2: DataTypes.TEXT,
          bazId: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Bar = sequelize.define(
        'bar',
        { name: { type: DataTypes.STRING, primaryKey: true }, name2: DataTypes.TEXT },
        { timestamps: false },
      );
      const Baz = sequelize.define(
        'baz',
        { name: { type: DataTypes.STRING, primaryKey: true }, quxId: DataTypes.STRING },
        { timestamps: false },
      );
      const Qux = sequelize.define(
        'qux',
        { name: { type: DataTypes.STRING, primaryKey: true } },
        { timestamps: false },
      );

      Foo.belongsTo(Bar, { foreignKey: 'name' });
      Baz.hasMany(Foo, { foreignKey: 'bazId' });
      Qux.hasMany(Baz, { foreignKey: 'quxId' });
      Foo.addScope('defaultScope', { include: [{ model: Bar, on }] });

      return { Foo, Bar, Baz, Qux };
    }

    async function seed({ Bar, Baz, Foo, Qux }, sequelize) {
      await sequelize.sync({ force: true });
      await Qux.create({ name: '1' });
      await Baz.create({ name: '1', quxId: '1' });
      await Bar.create({ name: '1', name2: '1' });
      await Bar.create({ name: '2', name2: '2' });
      await Foo.create({ name: '1', name2: '1', bazId: '1' });
    }

    for (const [label, makeOn] of [
      ['Op.col', () => ({ name2: { [Op.col]: 'foo.name2' } })],
      ['col()', () => ({ name2: sql.col('foo.name2') })],
      ['sql.where', () => sql.where(sql.col('foo.name2'), Op.eq, sql.attribute('name2'))],
    ]) {
      it(`resolves ${label} when the scope owner is the queried model`, async function () {
        const models = defineModels(this.sequelize, makeOn());
        await seed(models, this.sequelize);

        const foo = await models.Foo.findOne({ where: { name: '1' } });
        expect(foo.bar.toJSON()).to.eql({ name: '1', name2: '1' });
      });

      it(`resolves ${label} when the scope owner is included`, async function () {
        const models = defineModels(this.sequelize, makeOn());
        await seed(models, this.sequelize);

        const baz = await models.Baz.findOne({
          where: { name: '1' },
          include: [{ model: models.Foo }],
        });
        expect(baz.foos[0].bar.toJSON()).to.eql({ name: '1', name2: '1' });
      });

      it(`resolves ${label} when the scope owner is included at a deeper level`, async function () {
        const models = defineModels(this.sequelize, makeOn());
        await seed(models, this.sequelize);

        const qux = await models.Qux.findOne({
          where: { name: '1' },
          include: [{ model: models.Baz, include: [{ model: models.Foo }] }],
        });
        expect(qux.bazs[0].foos[0].bar.toJSON()).to.eql({ name: '1', name2: '1' });
      });

      it(`resolves ${label} when the scope owner is included separately`, async function () {
        const models = defineModels(this.sequelize, makeOn());
        await seed(models, this.sequelize);

        const baz = await models.Baz.findOne({
          where: { name: '1' },
          include: [{ model: models.Foo, separate: true }],
        });
        expect(baz.foos[0].bar.toJSON()).to.eql({ name: '1', name2: '1' });
      });

      it(`resolves ${label} when the scope owner is included with a limit`, async function () {
        const models = defineModels(this.sequelize, makeOn());
        await seed(models, this.sequelize);

        const baz = await models.Baz.findOne({
          where: { name: '1' },
          include: [{ model: models.Foo, limit: 1 }],
        });
        expect(baz.foos[0].bar.toJSON()).to.eql({ name: '1', name2: '1' });
      });
    }
  });
});
