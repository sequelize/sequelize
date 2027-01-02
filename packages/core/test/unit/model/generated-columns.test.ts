import type { CreationOptional, InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { DataTypes, Model, sql } from '@sequelize/core';
import { Attribute, GeneratedAs, NotNull } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, sequelize } from '../../support.js';

describe('Model generated attributes', () => {
  const vars = beforeAll2(() => {
    class LineItem extends Model<InferAttributes<LineItem>, InferCreationAttributes<LineItem>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.INTEGER)
      @NotNull
      declare price: number;

      @Attribute(DataTypes.INTEGER)
      @NotNull
      @GeneratedAs(sql`${sql.attribute('price')} * 2`)
      declare doublePrice: CreationOptional<number>;

      @Attribute(DataTypes.INTEGER)
      @GeneratedAs({ expression: sql`${sql.attribute('price')} * 3`, stored: false })
      declare triplePrice: CreationOptional<number>;
    }

    sequelize.addModels([LineItem]);

    return { LineItem };
  });

  it('@GeneratedAs sets the generatedAs option', () => {
    const attributes = vars.LineItem.getAttributes();

    expect(attributes.doublePrice.generatedAs).to.deep.equal(sql`${sql.attribute('price')} * 2`);
    expect(attributes.triplePrice.generatedAs).to.deep.equal({
      expression: sql`${sql.attribute('price')} * 3`,
      stored: false,
    });
  });

  it('lists generated attributes in generatedAttributeNames', () => {
    expect([...vars.LineItem.modelDefinition.generatedAttributeNames]).to.deep.equal([
      'doublePrice',
      'triplePrice',
    ]);
  });

  it('ignores values set on generated attributes', () => {
    const item = vars.LineItem.build({ price: 1, doublePrice: 5 });
    expect(item.doublePrice).to.be.undefined;

    item.doublePrice = 5;
    expect(item.doublePrice).to.be.undefined;
    expect(item.changed()).to.deep.equal(['price']);
  });

  if (sequelize.dialect.supports.dataTypes.JSON) {
    it('ignores nested values set on generated JSON attributes', () => {
      const Item = sequelize.define<any>('JsonItem', {
        price: DataTypes.INTEGER,
        details: { type: DataTypes.JSON, generatedAs: sql`${sql.attribute('price')}` },
      });
      const item = Item.build({ details: { a: 1 } }, { raw: true });

      item.set('details.a', 2);
      expect(item.details).to.deep.equal({ a: 1 });
    });
  }

  it('rejects generatedAs on a DataTypes.VIRTUAL attribute', () => {
    expect(() =>
      sequelize.define('VirtualItem', {
        total: { type: DataTypes.VIRTUAL(DataTypes.INTEGER), generatedAs: sql`1` },
      }),
    ).to.throwWithCause('cannot use both DataTypes.VIRTUAL');
  });

  it('keeps values loaded from the database', () => {
    const item = vars.LineItem.build({ price: 1, doublePrice: 2 }, { raw: true });

    expect(item.doublePrice).to.equal(2);
  });

  it('writes models without generated attributes as before: one query, same returning option', async () => {
    const Plain = sequelize.define(
      'Plain',
      { id: { type: DataTypes.INTEGER, primaryKey: true }, price: DataTypes.INTEGER },
      { timestamps: false },
    );
    const insert = sinon
      .stub(sequelize.queryInterface, 'insert')
      .callsFake(async instance => [instance, 1] as any);
    const update = sinon
      .stub(sequelize.queryInterface, 'update')
      .callsFake(async instance => [instance, 1] as any);
    const queryRaw = sinon.stub(sequelize, 'queryRaw').rejects(new Error('unexpected query'));

    try {
      const item = await Plain.create({ id: 1, price: 1 });
      item.set('price', 2);
      await item.save();

      expect(insert.callCount).to.equal(1);
      expect(insert.firstCall.args[3]).to.have.property('returning', true);
      expect(update.callCount).to.equal(1);
      expect(update.firstCall.args[4]?.returning).to.be.undefined;
      expect(queryRaw.callCount).to.equal(0);
    } finally {
      insert.restore();
      update.restore();
      queryRaw.restore();
    }
  });

  it('does not validate generated attributes, the database computes them', async () => {
    // doublePrice is NOT NULL, but no value is provided
    await vars.LineItem.build({ price: 1 }).validate();
  });

  if (sequelize.dialect.supports.inserts.updateOnDuplicate) {
    it('removes generated attributes from updateOnDuplicate', async () => {
      const stub = sinon.stub(sequelize.queryInterface, 'bulkInsert').resolves([]);

      try {
        await vars.LineItem.bulkCreate([{ price: 1 }], {
          updateOnDuplicate: ['price', 'doublePrice'],
        });

        expect(stub.getCall(0).args[2]).to.have.deep.property('updateOnDuplicate', ['price']);
      } finally {
        stub.restore();
      }
    });
  }
});
