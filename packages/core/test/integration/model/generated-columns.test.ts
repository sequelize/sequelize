import type {
  BaseSqlExpression,
  CreationOptional,
  GeneratedColumnOptions,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, ForeignKeyConstraintError, Model, sql } from '@sequelize/core';
import {
  Attribute,
  BelongsTo,
  GeneratedAs,
  NotNull,
  PrimaryKey,
  Table,
  Unique,
} from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import semver from 'semver';
import { getTestDialect, sequelize } from '../support.js';

const dialect = sequelize.dialect;
const { stored, virtual } = dialect.supports.generatedColumns;

let modelCount = 0;

async function syncLineItem({
  generatedAs = sql`${sql.attribute('unitPrice')} * ${sql.attribute('quantity')}`,
  indexed = false,
  alter = false,
  hasTrigger = false,
}: {
  generatedAs?: BaseSqlExpression | GeneratedColumnOptions;
  indexed?: boolean;
  alter?: boolean;
  hasTrigger?: boolean;
} = {}) {
  @Table({
    modelName: `LineItem${modelCount++}`,
    tableName: 'line_items',
    underscored: true,
    timestamps: false,
    hasTrigger,
    indexes: indexed ? [{ fields: ['total'] }] : [],
  })
  class LineItem extends Model<InferAttributes<LineItem>, InferCreationAttributes<LineItem>> {
    declare id: CreationOptional<number>;

    @Attribute(DataTypes.INTEGER)
    @NotNull
    declare unitPrice: number;

    @Attribute(DataTypes.INTEGER)
    @NotNull
    declare quantity: number;

    @Attribute(DataTypes.INTEGER)
    @GeneratedAs(generatedAs)
    declare total: CreationOptional<number>;
  }

  sequelize.addModels([LineItem]);
  await LineItem.sync(alter ? { alter } : { force: true });

  return LineItem;
}

(stored || virtual ? describe : describe.skip)('Model generated columns', () => {
  before(function () {
    // generated columns were added in PostgreSQL 12
    if (dialect.name === 'postgres' && semver.lt(sequelize.getDatabaseVersion(), '12.0.0')) {
      this.skip();
    }
  });

  it('computes the value when the row is written', async () => {
    const LineItem = await syncLineItem();

    const item = await LineItem.create({ unitPrice: 3, quantity: 2, total: 100 });
    expect(item.total).to.equal(6);

    await item.update({ quantity: 5 });
    expect(item.total).to.equal(15);
    expect(item.changed()).to.equal(false);

    await item.reload();
    expect(item.total).to.equal(15);
  });

  for (const hasTrigger of [false, true]) {
    it(`only refreshes the generated attributes after an update (hasTrigger: ${hasTrigger})`, async () => {
      const LineItem = await syncLineItem({ hasTrigger });
      const { id } = await LineItem.create({ unitPrice: 3, quantity: 2 });

      // an unsaved change survives saving another attribute
      const item = (await LineItem.findByPk(id))!;
      item.unitPrice = 10;
      await item.update({ quantity: 5 });
      expect(item.total).to.equal(15);
      expect(item.unitPrice).to.equal(10);
      expect(item.changed()).to.deep.equal(['unitPrice']);

      // attributes left out of the query stay out
      const partial = (await LineItem.findByPk(id, { attributes: ['id', 'quantity'] }))!;
      await partial.update({ quantity: 6 });
      expect(partial.get({ plain: true })).to.deep.equal({ id, quantity: 6, total: 18 });
    });
  }

  if (dialect.supports.returnValues) {
    it('refreshes the generated attributes that "returning" leaves out', async () => {
      const LineItem = await syncLineItem();
      const item = await LineItem.create({ unitPrice: 3, quantity: 2 });

      await item.update({ quantity: 5 }, { returning: ['quantity'] });
      expect(item.total).to.equal(15);
    });
  }

  if (['mysql', 'postgres'].includes(dialect.name)) {
    async function syncGeneratedCode() {
      const Code = sequelize.define(
        'GeneratedCode',
        {
          value: { type: DataTypes.INTEGER, allowNull: false },
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            generatedAs: sql`${sql.attribute('value')} + 1`,
          },
        },
        { timestamps: false },
      );
      await Code.sync({ force: true });

      return Code;
    }

    it('creates a row whose generated primary key the insert does not return', async () => {
      const Code = await syncGeneratedCode();

      await Code.create({ value: 3 }, { returning: false });
      expect(await Code.findByPk(4)).to.not.equal(null);

      // the update changes the key, which the instance does not know if the database does not return it
      const code = await Code.findByPk<any>(4, { rejectOnEmpty: true });
      await code.update({ value: 5 }, { returning: false });
      expect(code.id).to.equal(undefined);
      await expect(code.update({ value: 6 }, { returning: false })).to.be.rejectedWith(
        'primary key',
      );
    });

    it('does not write a generated primary key in bulkCreate', async () => {
      const Code = await syncGeneratedCode();

      await Code.bulkCreate([{ value: 3 }, { value: 5 }]);
      await Code.bulkCreate([{ value: 7 }], { fields: ['id', 'value'] });

      const codes = await Code.findAll<any>({ order: ['id'] });
      expect(codes.map(code => code.id)).to.deep.equal([4, 6, 8]);
    });
  }

  it('does not write generated attributes listed in fields', async () => {
    const LineItem = await syncLineItem();
    const item = await LineItem.create({ unitPrice: 3, quantity: 2 });

    item.quantity = 4;
    item.changed('total', true);
    await item.save({ fields: ['quantity', 'total'] });
    expect(item.total).to.equal(12);
    expect(item.changed()).to.equal(false);
  });

  it('reads the generated attributes back regardless of the default scope', async () => {
    const LineItem = await syncLineItem({ hasTrigger: true });
    LineItem.addScope('defaultScope', { where: { quantity: 1 } }, { override: true });

    const item = await LineItem.create({ unitPrice: 3, quantity: 2 });
    expect(item.total).to.equal(6);
    await item.update({ quantity: 4 });
    expect(item.total).to.equal(12);

    // some dialects return the attributes that are listed, this one never is
    await item.update({ quantity: 5 }, { returning: false });
    expect(item.total).to.equal(15);
    expect(sequelize.models.get(LineItem.modelDefinition.modelName)).to.equal(LineItem);
  });

  it('does not write generated columns in bulkCreate', async () => {
    const LineItem = await syncLineItem();

    await LineItem.bulkCreate([
      { unitPrice: 2, quantity: 2, total: 100 },
      { unitPrice: 3, quantity: 3 },
    ]);

    const items = await LineItem.findAll({ order: ['id'] });
    expect(items.map(item => item.total)).to.deep.equal([4, 9]);
  });

  if (dialect.supports.inserts.updateOnDuplicate) {
    it('does not update generated columns in bulkCreate with updateOnDuplicate', async () => {
      const LineItem = await syncLineItem();
      const item = await LineItem.create({ unitPrice: 1, quantity: 1 });

      await LineItem.bulkCreate([{ id: item.id, unitPrice: 4, quantity: 1 }], {
        updateOnDuplicate: ['unitPrice', 'quantity', 'total'],
      });

      await item.reload();
      expect(item.total).to.equal(4);

      await expect(
        LineItem.bulkCreate([{ id: item.id, unitPrice: 5, quantity: 1 }], {
          updateOnDuplicate: ['total'],
        }),
      ).to.be.rejectedWith(
        'updateOnDuplicate must include an attribute that Sequelize can update.',
      );
    });
  }

  it('keeps generated columns through sync({ alter: true })', async () => {
    await (await syncLineItem({ indexed: true })).create({ unitPrice: 3, quantity: 2 });

    const LineItem = await syncLineItem({ indexed: true, alter: true });

    const created = await LineItem.create({ unitPrice: 5, quantity: 5 });
    const items = await LineItem.findAll({ order: ['id'] });
    expect(items.map(item => item.total)).to.deep.equal([6, 25]);
    expect(items[1].id).to.equal(created.id);
  });

  it('adds generated columns to existing tables with sync({ alter: true })', async () => {
    const OldLineItem = sequelize.define(
      'OldLineItem',
      {
        unitPrice: { type: DataTypes.INTEGER, allowNull: false },
        quantity: { type: DataTypes.INTEGER, allowNull: false },
      },
      { tableName: 'line_items', underscored: true, timestamps: false },
    );
    // Db2 puts the tables that reference the altered table in set integrity pending state
    const Note = sequelize.define(
      'LineItemNote',
      { lineItemId: { type: DataTypes.INTEGER, references: { table: 'line_items', key: 'id' } } },
      { timestamps: false },
    );
    await OldLineItem.sync({ force: true });
    await Note.sync({ force: true });
    const oldItem = await OldLineItem.create({ unitPrice: 3, quantity: 2 });
    await Note.create({ lineItemId: oldItem.get('id') });

    const LineItem = await syncLineItem({ alter: true });

    const [item] = await LineItem.findAll();
    expect(item.total).to.equal(6);

    await Note.create({ lineItemId: item.id });
    expect(await Note.count()).to.equal(2);
  });

  it('adds generated columns after the columns they read with sync({ alter: true })', async () => {
    const options = { tableName: 'line_items', timestamps: false };
    await sequelize
      .define('OldLineItem', { quantity: DataTypes.INTEGER }, options)
      .sync({ force: true });
    const LineItem = sequelize.define<any>(
      'LineItem',
      {
        quantity: DataTypes.INTEGER,
        total: {
          type: DataTypes.INTEGER,
          generatedAs: sql`${sql.attribute('quantity')} * ${sql.attribute('price')}`,
        },
        price: DataTypes.INTEGER,
      },
      options,
    );
    await LineItem.sync({ alter: true });

    const item = await LineItem.create({ quantity: 2, price: 3 });
    expect(item.total).to.equal(6);
  });

  it('refuses to make an existing column generated with sync({ alter: true })', async () => {
    await sequelize
      .define(
        'OldLineItem',
        {
          unitPrice: DataTypes.INTEGER,
          quantity: DataTypes.INTEGER,
          total: DataTypes.INTEGER,
        },
        { tableName: 'line_items', underscored: true, timestamps: false },
      )
      .sync({ force: true });

    await expect(syncLineItem({ alter: true })).to.be.rejectedWith('Column "total" of table');
  });

  it('enforces allowNull: false', async () => {
    const Item = sequelize.define<any>(
      'NullableItem',
      {
        quantity: DataTypes.INTEGER,
        total: {
          type: DataTypes.INTEGER,
          allowNull: false,
          generatedAs: sql`${sql.attribute('quantity')} * 2`,
        },
      },
      { timestamps: false },
    );
    await Item.sync({ force: true });

    const item = await Item.create({ quantity: 2 });
    expect(item.total).to.equal(4);
    await expect(Item.create({ quantity: null })).to.be.rejected;
  });

  it('supports generated foreign keys, and foreign keys to generated columns', async () => {
    @Table({ modelName: 'GeneratedTenant', timestamps: false })
    class Tenant extends Model<InferAttributes<Tenant>, InferCreationAttributes<Tenant>> {
      @Attribute(DataTypes.INTEGER)
      @PrimaryKey
      declare id: number;

      @Attribute(DataTypes.STRING)
      @NotNull
      declare name: string;

      @Attribute(DataTypes.STRING)
      @Unique
      @GeneratedAs(sql`lower(${sql.attribute('name')})`)
      declare slug: CreationOptional<string>;

      declare documents?: NonAttribute<Document[]>;
    }

    @Table({ modelName: 'GeneratedDocument', timestamps: false })
    class Document extends Model<InferAttributes<Document>, InferCreationAttributes<Document>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.INTEGER)
      @NotNull
      declare externalTenantId: number;

      @Attribute(DataTypes.INTEGER)
      @GeneratedAs(sql`${sql.attribute('externalTenantId')} - 1000`)
      declare tenantId: CreationOptional<number>;

      @BelongsTo(() => Tenant, {
        foreignKey: 'tenantId',
        inverse: { as: 'documents', type: 'hasMany' },
      })
      declare tenant?: NonAttribute<Tenant>;

      @Attribute(DataTypes.STRING)
      declare tenantSlug: string | null;

      @BelongsTo(() => Tenant, { foreignKey: 'tenantSlug', targetKey: 'slug' })
      declare tenantBySlug?: NonAttribute<Tenant>;
    }

    sequelize.addModels([Tenant, Document]);
    await Tenant.sync({ force: true });
    await Document.sync({ force: true });

    await Tenant.create({ id: 1, name: 'Acme' });
    await Document.create({ externalTenantId: 1001, tenantSlug: 'acme' });

    // not findOne: Oracle 18 crashes (ORA-07445) when a row limit meets a join on a foreign key to a virtual column
    const [document] = await Document.findAll({ include: ['tenant', 'tenantBySlug'] });
    expect(document.tenant?.id).to.equal(1);
    expect(document.tenantBySlug?.id).to.equal(1);

    const tenant = await Tenant.findByPk(1, { include: ['documents'], rejectOnEmpty: true });
    expect(tenant.documents).to.have.length(1);

    await expect(Document.create({ externalTenantId: 1009, tenantSlug: null })).to.be.rejectedWith(
      ForeignKeyConstraintError,
    );
  });

  it('supports virtual generated columns', async function () {
    // virtual generated columns were added in PostgreSQL 18
    if (
      !virtual ||
      (dialect.name === 'postgres' && semver.lt(sequelize.getDatabaseVersion(), '18.0.0'))
    ) {
      this.skip();
    }

    const LineItem = await syncLineItem({
      generatedAs: {
        expression: sql`${sql.attribute('unitPrice')} * ${sql.attribute('quantity')}`,
        stored: false,
      },
    });

    const item = await LineItem.create({ unitPrice: 4, quantity: 2 });
    await item.reload();
    expect(item.total).to.equal(8);
  });

  if (getTestDialect() === 'sqlite3') {
    describe('sqlite3', () => {
      beforeEach(async () => {
        // SQLite keeps the expressions of generated columns only in the CREATE TABLE statement
        await sequelize.queryRaw(
          `CREATE TABLE "tricky" ("a, b" VARCHAR(255), [x)] INTEGER, "as (" TEXT GENERATED ALWAYS AS ('x), AS (' || "a, b" || [x)]) STORED, [e""] INTEGER /* AS (0), */ AS ((1 + ([x)])) * 3), "plain" TEXT)`,
        );
        await sequelize.queryRaw(`INSERT INTO "tricky" ("a, b", [x)]) VALUES ('a', 1)`);
      });

      it('describeTable reads the expression of generated columns', async () => {
        const columns = await sequelize.queryInterface.describeTable('tricky');

        expect(columns['a, b'].generatedAs).to.be.undefined;
        expect(columns['as ('].generatedAs).to.deep.equal({
          expression: sql.literal(`'x), AS (' || "a, b" || [x)]`),
          stored: true,
        });
        expect(columns['e""'].generatedAs).to.deep.equal({
          expression: sql.literal('(1 + ([x)])) * 3'),
          stored: false,
        });
      });

      it('keeps generated columns when the table is rebuilt', async () => {
        await sequelize.queryInterface.changeColumn('tricky', 'x)', {
          type: DataTypes.INTEGER,
          allowNull: false,
        });
        await sequelize.queryInterface.renameColumn('tricky', 'plain', 'renamed');

        const [rows] = await sequelize.queryRaw(`SELECT * FROM "tricky"`);
        expect(rows).to.deep.equal([
          { 'a, b': 'a', 'x)': 1, 'as (': 'x), AS (a1', 'e""': 6, renamed: null },
        ]);
      });

      it('reads the expression whatever the quotes and comments around it', async () => {
        await sequelize.queryRaw(
          `CREATE TABLE \`commented\` (a INTEGER, 'it''s' INTEGER AS (a + 1), /* (note) */ c INTEGER AS /* (2) */ (a + 2))`,
        );

        const columns = await sequelize.queryInterface.describeTable('commented');
        expect(columns["it's"].generatedAs!.expression).to.deep.equal(sql.literal('a + 1'));
        expect(columns.c.generatedAs!.expression).to.deep.equal(sql.literal('a + 2'));
      });

      it('keeps AUTOINCREMENT when a stored generated column is added', async () => {
        const Item = sequelize.define('AutoIncrementItem', { a: DataTypes.INTEGER });
        await Item.sync({ force: true });
        await sequelize.queryInterface.addColumn(Item.table, 'b', {
          type: DataTypes.INTEGER,
          generatedAs: sql`a + 1`,
        });

        const [[{ sql: createTableSql }]] = (await sequelize.queryRaw(
          `SELECT sql FROM sqlite_master WHERE name = 'AutoIncrementItems'`,
        )) as [Array<{ sql: string }>, unknown];
        expect(createTableSql).to.include('PRIMARY KEY AUTOINCREMENT');
      });

      for (const [name, definition] of [
        ['a CHECK constraint', '`a` INTEGER CHECK (a > 0)'],
        ['a UNIQUE constraint', '`a` INTEGER, `b` INTEGER, UNIQUE (a, b)'],
        ['a trigger', '`a` INTEGER'],
      ]) {
        it(`refuses to add a stored generated column to a table with ${name}`, async () => {
          await sequelize.queryRaw(`CREATE TABLE \`constrained\` (${definition})`);
          if (name === 'a trigger') {
            await sequelize.queryRaw(
              'CREATE TRIGGER constrained_trigger AFTER INSERT ON `constrained` BEGIN SELECT 1; END',
            );
          }

          const addColumn = async (isStored: boolean) =>
            sequelize.queryInterface.addColumn('constrained', 'c', {
              type: DataTypes.INTEGER,
              generatedAs: { expression: sql`a + 1`, stored: isStored },
            });
          await expect(addColumn(true)).to.be.rejectedWith('which would lose its triggers');
          await addColumn(false);
        });
      }

      it('makes a generated column a plain one with changeColumn', async () => {
        await sequelize.queryInterface.changeColumn('tricky', 'e""', DataTypes.INTEGER);

        const columns = await sequelize.queryInterface.describeTable('tricky');
        expect(columns['e""'].generatedAs).to.be.undefined;
        const [rows] = await sequelize.queryRaw(`SELECT [e""] AS "value" FROM "tricky"`);
        expect(rows).to.deep.equal([{ value: 6 }]);
      });

      for (const schema of ['', 'archive']) {
        it(`refuses to add a stored generated column in a transaction to a table that others reference (schema: ${schema})`, async () => {
          const Parent = sequelize.define('GeneratedParent', { a: DataTypes.INTEGER }, { schema });
          const Child = sequelize.define('GeneratedChild', {});
          Child.belongsTo(Parent, { foreignKey: { name: 'parentId', onDelete: 'CASCADE' } });
          await Parent.sync({ force: true });
          await Child.sync({ force: true });
          const parent = await Parent.create({ a: 1 });
          await Child.create({ parentId: parent.get('id') });
          const attribute = { type: DataTypes.INTEGER, generatedAs: sql`a + 1` };

          await expect(
            sequelize.transaction(async transaction =>
              sequelize.queryInterface.addColumn(Parent.table, 'b', attribute, { transaction }),
            ),
          ).to.be.rejectedWith('other tables reference it (GeneratedChildren)');

          await sequelize.queryInterface.addColumn(Parent.table, 'b', attribute);
          expect(await Child.count()).to.equal(1);
        });
      }

      it('refuses to add a stored generated column that already exists', async () => {
        await sequelize.queryRaw(`UPDATE "tricky" SET "plain" = 'kept'`);

        await expect(
          sequelize.queryInterface.addColumn('tricky', 'plain', {
            type: DataTypes.TEXT,
            generatedAs: sql`'computed'`,
          }),
        ).to.be.rejectedWith('Cannot add column "plain" to table `tricky`, it already exists.');

        const [rows] = await sequelize.queryRaw(`SELECT "plain" FROM "tricky"`);
        expect(rows).to.deep.equal([{ plain: 'kept' }]);
      });
    });
  }
});
