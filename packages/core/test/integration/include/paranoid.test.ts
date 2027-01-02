import type {
  HasManyAddAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import type { SinonFakeTimers } from 'sinon';
import { sequelize, useFakeTimers } from '../support.js';

describe('Paranoid', () => {
  let clock: SinonFakeTimers;
  let A: ModelStatic;
  let B: ModelStatic;

  beforeEach(async () => {
    A = sequelize.define('A', { name: DataTypes.STRING }, { paranoid: true });
    B = sequelize.define('B', { name: DataTypes.STRING }, { paranoid: true });
    const C = sequelize.define('C', { name: DataTypes.STRING }, { paranoid: true });
    const D = sequelize.define('D', { name: DataTypes.STRING }, { paranoid: true });

    A.belongsTo(B);
    A.belongsToMany(D, { through: 'a_d' });
    A.hasMany(C);

    B.hasMany(A);
    B.hasMany(C);

    C.belongsTo(A);
    C.belongsTo(B);

    D.belongsToMany(A, { through: 'a_d' });

    await sequelize.sync({ force: true });
  });

  before(() => {
    clock = useFakeTimers();
  });

  after(() => {
    clock.restore();
  });

  it('paranoid with timestamps: false should be ignored / not crash', async () => {
    const Test = sequelize.define(
      'Test',
      {
        name: DataTypes.STRING,
      },
      {
        timestamps: false,
        paranoid: true,
      },
    );

    await sequelize.sync({ force: true });

    await Test.findByPk(1);
  });

  it('test if non required is marked as false', async () => {
    const options = {
      include: [
        {
          model: B,
          required: false,
        },
      ],
    };

    await A.findOne(options);
    expect(options.include[0].required).to.equal(false);
  });

  it('test if required is marked as true', async () => {
    const options = {
      include: [
        {
          model: B,
          required: true,
        },
      ],
    };

    await A.findOne(options);
    expect(options.include[0].required).to.equal(true);
  });

  it('should not load paranoid, destroyed instances, with a non-paranoid parent', async () => {
    interface XModel extends Model<InferAttributes<XModel>, InferCreationAttributes<XModel>> {
      name: string | null;
      addY: HasManyAddAssociationMixin<Model, number>;
      ys?: NonAttribute<Model[]>;
    }

    const X = sequelize.define<XModel>(
      'x',
      {
        name: DataTypes.STRING,
      },
      {
        paranoid: false,
      },
    );

    const Y = sequelize.define(
      'y',
      {
        name: DataTypes.STRING,
      },
      {
        timestamps: true,
        paranoid: true,
      },
    );

    X.hasMany(Y);

    await sequelize.sync({ force: true });

    const [x0, y] = await Promise.all([X.create(), Y.create()]);

    await x0.addY(y);
    await y.destroy();
    // prevent CURRENT_TIMESTAMP to be same
    clock.tick(1000);

    const [x] = await X.findAll({
      include: [Y],
    });

    expect(x.ys).to.have.length(0);
  });
});
