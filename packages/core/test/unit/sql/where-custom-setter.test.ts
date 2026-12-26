import type { ModelStatic } from '@sequelize/core';
import { DataTypes, literal, Model, Op, Sequelize } from '@sequelize/core';
import { SqliteDialect } from '@sequelize/sqlite3';
import { expect } from 'chai';

const sqliteMemoryOptions = {
  dialect: SqliteDialect,
  storage: ':memory:' as const,
  pool: { max: 1, idle: Number.POSITIVE_INFINITY, maxUses: Number.POSITIVE_INFINITY },
};

function defineDataModel(sequelize: Sequelize, modelName = 'data') {
  class Data extends Model {}

  Data.init(
    {
      value: {
        type: DataTypes.STRING,
        get() {
          return JSON.parse(this.getDataValue('value'));
        },
        set(value: unknown) {
          this.setDataValue('value', JSON.stringify(value));
        },
      },
    },
    { sequelize, modelName, timestamps: true },
  );

  return Data;
}

describe('where clause custom setters (#18252)', () => {
  let sequelize: Sequelize;
  let Data: ModelStatic<Model>;

  beforeEach(async () => {
    sequelize = new Sequelize(sqliteMemoryOptions);
    Data = defineDataModel(sequelize);
    await sequelize.sync({ force: true });
    await Data.create({ value: true });
  });

  afterEach(async () => {
    await sequelize.close();
  });

  it('applies custom setters to equality values in where clauses', async () => {
    const record = (await Data.findOne({ where: { value: true } }))!;
    expect(record).to.not.be.null;

    const byIdAndValue = await Data.findOne({
      where: { id: record.get('id'), value: true },
    });
    expect(byIdAndValue).to.not.be.null;

    const allWhere = await Data.findAll({ where: { value: true } });
    expect(allWhere).to.have.length(1);
  });

  it('applies custom setters with type validation enabled', async () => {
    const sequelizeWithValidation = new Sequelize({
      ...sqliteMemoryOptions,
      noTypeValidation: false,
    });
    const ValidatedData = defineDataModel(sequelizeWithValidation, 'dataValidated');
    await sequelizeWithValidation.sync({ force: true });
    const record = await ValidatedData.create({ value: true });

    expect(
      await ValidatedData.findOne({
        where: { id: record.id, value: true },
      }),
    ).to.not.be.null;

    expect(await ValidatedData.findAll({ where: { value: true } })).to.have.length(1);

    await sequelizeWithValidation.close();
  });

  it('applies custom setters that do not match simple type coercion', async () => {
    await sequelize.close();
    sequelize = new Sequelize(sqliteMemoryOptions);

    class PrefixedData extends Model {}

    PrefixedData.init(
      {
        value: {
          type: DataTypes.STRING,
          set(value: unknown) {
            this.setDataValue('value', `p:${JSON.stringify(value)}`);
          },
        },
      },
      { sequelize, modelName: 'prefixedData', timestamps: true },
    );
    await sequelize.sync({ force: true });
    await PrefixedData.create({ value: true });

    expect(await PrefixedData.findOne({ where: { value: true } })).to.not.be.null;
  });

  it('applies custom setters to Op.in values', async () => {
    await Data.create({ value: false });

    const rows = await Data.findAll({ where: { value: { [Op.in]: [true, false] } } });
    expect(rows).to.have.length(2);
  });

  it('does not transform literal where values', async () => {
    const rows = await Data.findAll({
      where: { value: literal(`'true'`) },
    });
    expect(rows).to.have.length(1);
  });

  it('does not transform null where values', async () => {
    await sequelize.close();
    sequelize = new Sequelize(sqliteMemoryOptions);

    class NullableData extends Model {}

    NullableData.init(
      {
        value: {
          type: DataTypes.STRING,
          allowNull: true,
          set(value: unknown) {
            if (value == null) {
              this.setDataValue('value', value);
            } else {
              this.setDataValue('value', `x:${value}`);
            }
          },
        },
      },
      { sequelize, modelName: 'nullableData', timestamps: true },
    );
    await sequelize.sync({ force: true });

    await NullableData.create({ value: null });

    const rows = await NullableData.findAll({ where: { value: null } });
    expect(rows).to.have.length(1);
  });
});
