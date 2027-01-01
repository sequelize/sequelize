import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import type { SinonStub } from 'sinon';
import sinon from 'sinon';
import { beforeAll2, sequelize } from '../../support.js';

describe('Model.bulkCreate', () => {
  const vars = beforeAll2(() => {
    const TestModel = sequelize.define(
      'TestModel',
      {
        accountId: {
          type: DataTypes.INTEGER(11).UNSIGNED,
          allowNull: false,
          field: 'account_id',
        },
        purchaseCount: {
          type: DataTypes.INTEGER(11).UNSIGNED,
          allowNull: false,
        },
      },
      { timestamps: false },
    );

    const stub: SinonStub = sinon.stub(sequelize.queryInterface, 'bulkInsert').resolves([]);

    return { TestModel, stub };
  });

  afterEach(() => {
    vars.stub.resetHistory();
  });

  after(() => {
    vars.stub.restore();
  });

  it('should not fail validation for renamed fields', async () => {
    const { stub, TestModel } = vars;

    await TestModel.bulkCreate([{ accountId: 42, purchaseCount: 4 }], {
      validate: true,
    });

    expect(stub.getCall(0).args[1]).to.deep.equal([{ account_id: 42, purchaseCount: 4, id: null }]);
  });

  if (sequelize.dialect.supports.inserts.updateOnDuplicate) {
    it('should map conflictAttributes to column names', async () => {
      const { stub, TestModel } = vars;

      // Note that the model also has an id key as its primary key.
      await TestModel.bulkCreate([{ accountId: 42, purchaseCount: 3 }], {
        conflictAttributes: ['accountId'],
        updateOnDuplicate: ['purchaseCount'],
      });

      expect(
        // Not worth checking that the reference of the array matches - just the contents.
        stub.getCall(0).args[2].upsertKeys,
      ).to.deep.equal(['account_id']);
    });

    it('should infer upsertKeys from unique indexes whose fields are objects', async () => {
      const { stub } = vars;

      const Model = sequelize.define(
        'IndexFieldObjectModel',
        {
          accountId: {
            type: DataTypes.INTEGER,
            field: 'account_id',
          },
          purchaseCount: DataTypes.INTEGER,
          name: DataTypes.STRING,
        },
        {
          timestamps: false,
          indexes: [
            {
              unique: true,
              fields: [{ name: 'account_id', order: 'DESC' }, 'purchaseCount'],
            },
            {
              name: 'index_field_object_model_lower_name',
              unique: true,
              fields: [sequelize.fn('lower', sequelize.col('name'))],
            },
          ],
        },
      );

      await Model.bulkCreate([{ accountId: 42, purchaseCount: 3, name: 'a' }], {
        updateOnDuplicate: ['name'],
      });

      expect(stub.getCall(0).args[2].upsertKeys).to.deep.equal(['account_id', 'purchaseCount']);
    });
  }
});
