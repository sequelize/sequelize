import type {
  CreationOptional,
  DataType,
  ForeignKey,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { expect } from 'chai';
import {
  beforeAll2,
  getTestDialect,
  isOracleJSONConstraintsSupported,
  sequelize,
  setResetMode,
} from '../support.js';

const dialectName = getTestDialect();
const { dataTypes, returnValues } = sequelize.dialect.supports;

interface TestCase {
  type: DataType;
  /** Two different values, in the format in which they are returned. */
  values: [unknown, unknown];
  /** The same values in another format, if that format is accepted as well. */
  inputs?: [unknown, unknown];
}

function range(lower: unknown, upper: unknown) {
  return [
    { value: lower, inclusive: true },
    { value: upper, inclusive: false },
  ];
}

function point(longitude: number, latitude: number) {
  return {
    type: 'Point',
    coordinates: [longitude, latitude],
    ...(dialectName === 'postgres' && {
      crs: { type: 'name', properties: { name: 'EPSG:4326' } },
    }),
  };
}

const date1 = new Date('2015-01-01T10:20:30.000Z');
const date2 = new Date('2016-12-31T00:00:00.000Z');
const date3 = new Date('2017-06-15T12:00:00.000Z');

const testCases: Record<string, TestCase> = {
  STRING: { type: DataTypes.STRING, values: ["Jenny's", 'a "quoted"\nvalue'] },
  TEXT: { type: DataTypes.TEXT, values: ["Jenny's", 'a "quoted"\nvalue'] },
  BOOLEAN: { type: DataTypes.BOOLEAN, values: [true, false] },
  INTEGER: { type: DataTypes.INTEGER, values: [2_147_483_647, -2_147_483_647] },
  DOUBLE: { type: DataTypes.DOUBLE, values: [1.5, -2.25] },
  DATE: { type: DataTypes.DATE, values: [date1, date2] },
  DATEONLY: { type: DataTypes.DATEONLY, values: ['2015-01-01', '1969-07-20'] },
  UUID: {
    type: DataTypes.UUID,
    values: ['7b0c9a52-3c7c-4c7e-9a0e-0d5c5b0f3f11', 'f2a9f3c6-58a3-4b3c-8d0e-7e3b6c7d8e9f'],
  },
  BLOB: { type: DataTypes.BLOB, values: [Buffer.from('abc'), Buffer.from([0, 255, 128])] },
  ENUM: { type: DataTypes.ENUM('happy', "1970's"), values: ['happy', "1970's"] },
  // FIXME: Oracle has no TIME data type
  ...(dialectName !== 'oracle' && {
    TIME: {
      type: DataTypes.TIME,
      inputs: ['10:20:30', '23:59:59'],
      values: dialectName === 'mssql' ? ['10:20:30.000', '23:59:59.000'] : ['10:20:30', '23:59:59'],
    },
  }),
  ...(dataTypes.BIGINT && {
    BIGINT: {
      type: DataTypes.BIGINT,
      values: ['9223372036854775807', '-9223372036854775807'],
    },
  }),
  ...(dataTypes.DECIMAL && {
    'DECIMAL(10, 2)': {
      type: DataTypes.DECIMAL(10, 2),
      inputs: [12_345_678.25, -1.75],
      values: ['12345678.25', '-1.75'],
    },
  }),
  ...(dataTypes.JSON && {
    JSON: { type: DataTypes.JSON, values: [{ name: "Jenny's" }, ['a', { b: '"c"' }]] },
  }),
  ...(dataTypes.JSONB && {
    JSONB: { type: DataTypes.JSONB, values: [{ name: "Jenny's" }, ['a', { b: '"c"' }]] },
  }),
  ...(dataTypes.GEOMETRY && {
    GEOMETRY: {
      type: DataTypes.GEOMETRY,
      values: [point(39.807_222, -76.984_722), point(39.828_333, -77.232_222)],
    },
  }),
  ...(dataTypes.DATETIME.infinity && {
    'DATE (infinity)': {
      type: DataTypes.DATE,
      values: [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
    },
  }),
  ...(dataTypes.DATEONLY.infinity && {
    'DATEONLY (infinity)': {
      type: DataTypes.DATEONLY,
      values: [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
    },
  }),
  ...(dataTypes.HSTORE && {
    HSTORE: {
      type: DataTypes.HSTORE,
      values: [
        { default: "'value'", mailing: 'false' },
        { should: '"update"', to: 'this\n' },
      ],
    },
  }),
  ...(dataTypes.RANGE && {
    'RANGE(DATE)': {
      type: DataTypes.RANGE(DataTypes.DATE),
      inputs: [[date1, date2], range(date2, date3)],
      values: [range(date1, date2), range(date2, date3)],
    },
    'RANGE(DECIMAL)': {
      type: DataTypes.RANGE(DataTypes.DECIMAL),
      inputs: [
        [0.65, 1],
        [0.8, 0.9],
      ],
      values: [range('0.65', '1'), range('0.8', '0.9')],
    },
  }),
  ...(dataTypes.ARRAY && {
    'ARRAY(TEXT)': {
      type: DataTypes.ARRAY(DataTypes.TEXT),
      values: [['foo@bar.com', 'bar@baz.com'], []],
    },
    'ARRAY(DATE)': { type: DataTypes.ARRAY(DataTypes.DATE), values: [[date1, date2], []] },
    'ARRAY(ENUM)': {
      type: DataTypes.ARRAY(DataTypes.ENUM('access', 'write', 'check')),
      values: [['access', 'write'], ['check']],
    },
  }),
  ...(dataTypes.ARRAY &&
    dataTypes.JSON && {
      'ARRAY(JSON)': {
        type: DataTypes.ARRAY(DataTypes.JSON),
        values: [[{ name: 'John Smith' }], [{ name: "Jenny's" }, { name: '"home"\n' }]],
      },
    }),
  ...(dataTypes.ARRAY &&
    dataTypes.HSTORE && {
      'ARRAY(HSTORE)': {
        type: DataTypes.ARRAY(DataTypes.HSTORE),
        values: [
          [{ number: '123456789', type: 'mobile' }],
          [
            { number: '8675309', type: "Jenny's" },
            { number: '5555554321', type: '"home\n"' },
          ],
        ],
      },
    }),
  ...(dataTypes.ARRAY &&
    dataTypes.RANGE && {
      'ARRAY(RANGE(DATE))': {
        type: DataTypes.ARRAY(DataTypes.RANGE(DataTypes.DATE)),
        inputs: [[[date1, date2]], [range(date1, date2), range(date2, date3)]],
        values: [[range(date1, date2)], [range(date1, date2), range(date2, date3)]],
      },
    }),
};

describe('Data types in each operation', () => {
  setResetMode('none');

  for (const [name, { type, values, inputs = values }] of Object.entries(testCases)) {
    describe(name, () => {
      const vars = beforeAll2(async () => {
        class Project extends Model<InferAttributes<Project>, InferCreationAttributes<Project>> {
          declare id: CreationOptional<number>;
          declare value: unknown;
          declare userId: ForeignKey<number | null>;
        }

        class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
          declare id: CreationOptional<number>;
          declare value: unknown;
          declare valueWithDefault: unknown;
          declare projects?: NonAttribute<Project[]>;
        }

        const columnName = 'the_value';
        Project.init({ value: { type, columnName } }, { sequelize });
        User.init(
          { value: { type, columnName }, valueWithDefault: { type, defaultValue: inputs[1] } },
          { sequelize },
        );
        User.hasMany(Project, { as: 'projects', foreignKey: 'userId' });

        await sequelize.sync({ force: true });

        return { User, Project };
      });

      async function expectStoredValue(id: number, expected: unknown) {
        const user = await vars.User.findByPk(id, { rejectOnEmpty: true });

        expect(user.value).to.deep.equal(expected);
      }

      it('supports create, and update and save of an instance', async () => {
        const user = await vars.User.create({ value: inputs[0] });
        await expectStoredValue(user.id, values[0]);

        await user.update({ value: inputs[1] });
        await expectStoredValue(user.id, values[1]);

        user.value = inputs[0];
        await user.save();
        await expectStoredValue(user.id, values[0]);
        await user.reload();
        expect(user.value).to.deep.equal(values[0]);
      });

      it('supports default values', async () => {
        const user = await vars.User.create({});
        await user.reload();

        expect(user.value).to.equal(null);
        expect(user.valueWithDefault).to.deep.equal(values[1]);
      });

      it('supports bulkCreate, and findAll with several rows', async function test() {
        // Before version 21, Oracle rejects the JSON value null
        if (
          name === 'JSON' &&
          dialectName === 'oracle' &&
          !(await isOracleJSONConstraintsSupported())
        ) {
          this.skip();
        }

        await vars.User.destroy({ where: {} });
        await vars.User.bulkCreate([{ value: inputs[0] }, { value: null }, { value: inputs[1] }]);
        const users = await vars.User.findAll({ order: ['id'] });

        expect(users.map(user => user.value)).to.deep.equal([values[0], null, values[1]]);
      });

      it('supports Model.update', async () => {
        const user = await vars.User.create({ value: inputs[0] });
        await vars.User.update({ value: inputs[1] }, { where: { id: user.id } });

        await expectStoredValue(user.id, values[1]);
      });

      // FIXME: Oracle does not parse the values of included rows
      (dialectName === 'oracle' ? it.skip : it)('supports includes', async () => {
        const user = await vars.User.create({ value: inputs[0] });
        await vars.Project.create({ value: inputs[0], userId: user.id });
        await vars.Project.create({ value: inputs[1], userId: user.id });
        await user.reload({ include: ['projects'], order: [['projects', 'id', 'ASC']] });

        expect(user.projects!.map(project => project.value)).to.deep.equal(values);
      });

      // FIXME: SQL Server returns the instances of Model.update with column names instead of attribute names
      if (returnValues === 'returning') {
        it('supports returned values', async () => {
          const user = await vars.User.create({ value: inputs[0] }, { returning: true });
          expect(user.value).to.deep.equal(values[0]);

          const [count, users] = await vars.User.update(
            { value: inputs[1] },
            { where: { id: user.id }, returning: true },
          );
          expect(count).to.equal(1);
          expect(users[0].value).to.deep.equal(values[1]);
        });
      }
    });
  }
});
