import type {
  DataType,
  InferAttributes,
  InferCreationAttributes,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes, ManualOnDelete, Model, ModelRepository, Transaction } from '@sequelize/core';
import { Attribute, PrimaryKey, Table, Version } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, expectsql, sequelize } from '../../support.js';

describe('ModelRepository#destroy', () => {
  const vars = beforeAll2(() => {
    @Table({
      noPrimaryKey: true,
    })
    class NoPk extends Model<InferAttributes<NoPk>, InferCreationAttributes<NoPk>> {}

    class SimpleId extends Model<InferAttributes<SimpleId>, InferCreationAttributes<SimpleId>> {
      declare id: number;
    }

    class CompositePk extends Model<
      InferAttributes<CompositePk>,
      InferCreationAttributes<CompositePk>
    > {
      @PrimaryKey
      @Attribute(DataTypes.INTEGER)
      declare id1: number;

      @PrimaryKey
      @Attribute(DataTypes.INTEGER)
      declare id2: number;
    }

    class VersionedSimpleId extends Model<
      InferAttributes<VersionedSimpleId>,
      InferCreationAttributes<VersionedSimpleId>
    > {
      declare id: number;

      @Version
      declare version: number;
    }

    sequelize.addModels([SimpleId, CompositePk, VersionedSimpleId, NoPk]);

    return { SimpleId, CompositePk, VersionedSimpleId, NoPk };
  });

  afterEach(() => {
    sinon.restore();
    vars.SimpleId.hooks.removeAllListeners();
  });

  it('throw an error if the model has no primary key', async () => {
    const { NoPk } = vars;
    const repository = NoPk.modelRepository;

    const instance = NoPk.build();

    await expect(repository._UNSTABLE_destroy(instance)).to.be.rejectedWith(
      'does not have a primary key attribute definition',
    );
  });

  it(`throws an error if the model's PK is not loaded`, async () => {
    const { SimpleId } = vars;
    const repository = SimpleId.modelRepository;

    const instance = SimpleId.build();

    await expect(repository._UNSTABLE_destroy(instance)).to.be.rejectedWith(
      'missing the value of its primary key',
    );
  });

  it('creates an optimized query for single-entity deletions', async () => {
    const stub = sinon.stub(sequelize, 'queryRaw');

    const { SimpleId } = vars;
    const repository = SimpleId.modelRepository;

    const instance = SimpleId.build({ id: 1 });

    await repository._UNSTABLE_destroy(instance);

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: `DELETE FROM [SimpleIds] WHERE [id] = 1`,
      mssql: `DELETE FROM [SimpleIds] WHERE [id] = 1; SELECT @@ROWCOUNT AS AFFECTEDROWS;`,
    });
  });

  it('creates an optimized query for non-composite PKs with no version', async () => {
    const stub = sinon.stub(sequelize, 'queryRaw');

    const { SimpleId } = vars;
    const repository = SimpleId.modelRepository;

    const instance1 = SimpleId.build({ id: 1 });
    const instance2 = SimpleId.build({ id: 2 });

    await repository._UNSTABLE_destroy([instance1, instance2]);

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: `DELETE FROM [SimpleIds] WHERE [id] IN (1, 2)`,
      mssql: `DELETE FROM [SimpleIds] WHERE [id] IN (1, 2); SELECT @@ROWCOUNT AS AFFECTEDROWS;`,
    });
  });

  it('creates a deoptimized query for composite PKs', async () => {
    const stub = sinon.stub(sequelize, 'queryRaw');

    const { CompositePk } = vars;
    const repository = CompositePk.modelRepository;

    const instance1 = CompositePk.build({ id1: 1, id2: 2 });
    const instance2 = CompositePk.build({ id1: 3, id2: 4 });

    await repository._UNSTABLE_destroy([instance1, instance2]);

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: `DELETE FROM [CompositePks] WHERE ([id1] = 1 AND [id2] = 2) OR ([id1] = 3 AND [id2] = 4)`,
      mssql: `DELETE FROM [CompositePks] WHERE ([id1] = 1 AND [id2] = 2) OR ([id1] = 3 AND [id2] = 4); SELECT @@ROWCOUNT AS AFFECTEDROWS;`,
    });
  });

  it('creates a deoptimized query if the model is versioned', async () => {
    const stub = sinon.stub(sequelize, 'queryRaw');

    const { VersionedSimpleId } = vars;
    const repository = VersionedSimpleId.modelRepository;

    const instance1 = VersionedSimpleId.build({ id: 1, version: 2 });
    const instance2 = VersionedSimpleId.build({ id: 3, version: 4 });

    await repository._UNSTABLE_destroy([instance1, instance2]);

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: `DELETE FROM [VersionedSimpleIds] WHERE ([id] = 1 AND [version] = 2) OR ([id] = 3 AND [version] = 4)`,
      mssql: `DELETE FROM [VersionedSimpleIds] WHERE ([id] = 1 AND [version] = 2) OR ([id] = 3 AND [version] = 4); SELECT @@ROWCOUNT AS AFFECTEDROWS;`,
    });
  });

  it('supports beforeDestroyMany/afterDestroyMany hooks', async () => {
    sinon.stub(sequelize, 'queryRaw');

    const { SimpleId } = vars;
    const repository = SimpleId.modelRepository;

    const instance1 = SimpleId.build({ id: 1 });
    const instance2 = SimpleId.build({ id: 2 });

    const beforeDestroyManySpy = sinon.spy();
    const afterDestroyManySpy = sinon.spy();

    SimpleId.hooks.addListener('beforeDestroyMany', beforeDestroyManySpy);
    SimpleId.hooks.addListener('afterDestroyMany', afterDestroyManySpy);

    await repository._UNSTABLE_destroy([instance1, instance2]);

    expect(beforeDestroyManySpy.callCount).to.eq(1);
    expect(beforeDestroyManySpy.getCall(0).args).to.deep.eq([
      [instance1, instance2],
      { manualOnDelete: 'paranoid' },
    ]);

    expect(afterDestroyManySpy.callCount).to.eq(1);
    expect(afterDestroyManySpy.getCall(0).args).to.deep.eq([
      [instance1, instance2],
      { manualOnDelete: 'paranoid' },
      undefined, // returned from queryRaw stub
    ]);
  });

  it('skips beforeDestroyMany/afterDestroyMany hooks if noHooks is passed', async () => {
    sinon.stub(sequelize, 'queryRaw');

    const { SimpleId } = vars;
    const repository = SimpleId.modelRepository;

    const instance1 = SimpleId.build({ id: 1 });
    const instance2 = SimpleId.build({ id: 2 });

    const beforeDestroyManySpy = sinon.spy();
    const afterDestroyManySpy = sinon.spy();

    SimpleId.hooks.addListener('beforeDestroyMany', beforeDestroyManySpy);
    SimpleId.hooks.addListener('afterDestroyMany', afterDestroyManySpy);

    await repository._UNSTABLE_destroy([instance1, instance2], { noHooks: true });

    expect(beforeDestroyManySpy.callCount).to.eq(0);
    expect(afterDestroyManySpy.callCount).to.eq(0);
  });

  it('allows modifying the list of instances in beforeDestroyMany', async () => {
    const stub = sinon.stub(sequelize, 'queryRaw');
    const { SimpleId } = vars;

    const repository = SimpleId.modelRepository;

    const instance1 = SimpleId.build({ id: 1 });
    const instance2 = SimpleId.build({ id: 2 });
    const instance3 = SimpleId.build({ id: 3 });

    SimpleId.hooks.addListener('beforeDestroyMany', instances => {
      instances.push(instance3);
    });

    await repository._UNSTABLE_destroy([instance1, instance2]);

    expect(stub.callCount).to.eq(1);
    const firstCall = stub.getCall(0);
    expectsql(firstCall.args[0], {
      default: `DELETE FROM [SimpleIds] WHERE [id] IN (1, 2, 3)`,
      mssql: `DELETE FROM [SimpleIds] WHERE [id] IN (1, 2, 3); SELECT @@ROWCOUNT AS AFFECTEDROWS;`,
    });
  });

  it('aborts if beforeDestroyMany removes all instances', async () => {
    const stub = sinon.stub(sequelize, 'queryRaw');
    const { SimpleId } = vars;

    const repository = SimpleId.modelRepository;

    const instance1 = SimpleId.build({ id: 1 });

    SimpleId.hooks.addListener('beforeDestroyMany', instances => {
      // remove all instances
      instances.splice(0, instances.length);
    });

    await repository._UNSTABLE_destroy([instance1]);

    expect(stub.callCount).to.eq(0);
  });

  describe('when cascading to a row that looks like the row that is being deleted', () => {
    const primaryKey = { type: DataTypes.INTEGER, primaryKey: true };

    async function getDeletedModels(...chain: Model[]): Promise<unknown[]> {
      for (const [i, { modelDefinition }] of chain.entries()) {
        sinon.stub(modelDefinition.model, 'findAll').resolves([chain[i]]);
        if (i > 0) {
          modelDefinition.model.belongsTo(chain[i - 1].modelDefinition.model, {
            foreignKey: { name: 'parentId', onDelete: 'CASCADE' },
            foreignKeyConstraints: false,
            targetKey: 'x',
          } as any);
        }
      }

      sinon
        .stub(sequelize, 'transaction')
        .callsFake(async (callback: any) => callback(new Transaction(sequelize, {})));
      const stub = sinon.stub(sequelize.queryInterface, 'bulkDelete').resolves(1);

      await chain[0].modelDefinition.model.modelRepository._UNSTABLE_destroy(chain[0], {
        manualOnDelete: ManualOnDelete.all,
      });

      return stub.getCalls().map(call => (call.args[0] as any).modelName);
    }

    it('deletes the row if only the order of the primary key columns is different', async () => {
      const options = { tableName: 'nodes', timestamps: false };
      const Parent = sequelize.define('XyNode', { x: primaryKey, y: primaryKey }, options);
      const Child = sequelize.define('YxNode', { y: primaryKey, x: primaryKey }, options);

      const deleted = await getDeletedModels(
        Parent.build({ x: 1, y: 2 }),
        Child.build({ x: 2, y: 1 }),
      );

      expect(deleted).to.deep.equal(['YxNode', 'XyNode']);
    });

    it('follows the cascades of another model that uses the same row', async () => {
      const options = { tableName: 'nodes', timestamps: false };
      const Parent = sequelize.define('OriginalNode', { x: primaryKey }, options);
      const Alias = sequelize.define('AliasNode', { x: primaryKey }, options);
      const Leaf = sequelize.define('LeafNode', { x: primaryKey }, { timestamps: false });

      const deleted = await getDeletedModels(
        Parent.build({ x: 1 }),
        Alias.build({ x: 1 }),
        Leaf.build({ x: 1 }),
      );

      expect(deleted).to.deep.equal(['LeafNode', 'AliasNode', 'OriginalNode']);
    });

    if (!sequelize.dialect.supports.schemas) {
      it('deletes the row if only the schema delimiter is different', async () => {
        const options = { tableName: 'nodes', schema: 'tenant', timestamps: false };
        const Parent = sequelize.define(
          'DotNode',
          { x: primaryKey },
          { ...options, schemaDelimiter: '.' },
        );
        const Child = sequelize.define(
          'UnderscoreNode',
          { x: primaryKey },
          { ...options, schemaDelimiter: '_' },
        );

        const deleted = await getDeletedModels(Parent.build({ x: 1 }), Child.build({ x: 1 }));

        expect(deleted).to.deep.equal(['UnderscoreNode', 'DotNode']);
      });
    }
  });

  describe('when cascading to rows of the same model', () => {
    function stubQueries(model: ModelStatic, ...foundInstances: Model[]) {
      const findAll = sinon.stub(model, 'findAll').resolves([]);
      for (const [i, instance] of foundInstances.entries()) {
        findAll.onCall(i).resolves([instance]);
      }

      sinon
        .stub(sequelize, 'transaction')
        .callsFake(async (callback: any) => callback(new Transaction(sequelize, {})));

      return sinon.stub(sequelize.queryInterface, 'bulkDelete').resolves(1);
    }

    const cascadeToParent = {
      foreignKey: { name: 'parentId', onDelete: 'CASCADE' },
      foreignKeyConstraints: false,
    } as const;

    it('uses the custom repository of the model, and does not expose internal options to hooks', async () => {
      const calls: unknown[] = [];

      class CustomRepository extends ModelRepository {
        async _UNSTABLE_destroy(instances: any, options: any) {
          calls.push([instances].flat().map((instance: Model) => instance.get('id')));

          return super._UNSTABLE_destroy(instances, { ...options });
        }
      }

      class Node extends Model<any, any> {
        static get modelRepository(): ModelRepository {
          return repository;
        }
      }

      Node.init({ parentId: DataTypes.INTEGER }, { sequelize });
      Node.belongsTo(Node, cascadeToParent);
      const repository = new CustomRepository(Node.modelDefinition);

      const first = Node.build({ id: 1, parentId: 2 });
      const second = Node.build({ id: 2, parentId: 1 });
      const bulkDelete = stubQueries(Node, second, first);
      const hookSymbols: symbol[] = [];
      Node.hooks.addListener('beforeDestroyMany', (_instances, options) => {
        hookSymbols.push(...Object.getOwnPropertySymbols(options));
      });

      await Node.modelRepository._UNSTABLE_destroy(first, { manualOnDelete: ManualOnDelete.all });

      expect(calls).to.deep.equal([[1], [2]]);
      expect(bulkDelete.callCount).to.equal(2);
      expect(hookSymbols).to.deep.equal([]);
      for (const call of bulkDelete.getCalls()) {
        expect(Object.getOwnPropertySymbols(call.args[1])).to.deep.equal([]);
      }
    });

    function itDistinguishesNumbersFromStrings(
      name: string,
      type: DataType,
      number: unknown,
      string: unknown,
    ) {
      it(`distinguishes numbers from strings in ${name} primary keys`, async () => {
        const Node = sequelize.define(
          'JsonNode',
          { id: { type, primaryKey: true }, parentId: type },
          { timestamps: false },
        );
        Node.belongsTo(Node, cascadeToParent);
        const bulkDelete = stubQueries(Node, Node.build({ id: string, parentId: number }));

        await Node.modelRepository._UNSTABLE_destroy(Node.build({ id: number }), {
          manualOnDelete: ManualOnDelete.all,
        });

        expect(bulkDelete.callCount).to.equal(2);
      });
    }

    if (sequelize.dialect.supports.dataTypes.JSONB) {
      itDistinguishesNumbersFromStrings('JSONB', DataTypes.JSONB, 1, '1');

      if (sequelize.dialect.supports.dataTypes.ARRAY) {
        itDistinguishesNumbersFromStrings(
          'ARRAY(JSONB)',
          DataTypes.ARRAY(DataTypes.JSONB),
          [1],
          ['1'],
        );
      }
    }
  });
});
