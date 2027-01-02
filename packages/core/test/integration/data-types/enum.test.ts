import type { InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import type { PostgresQueryInterface } from '@sequelize/postgres';
import { expect } from 'chai';
import { beforeEach2, sequelize, setResetMode } from '../support.js';
import { testSimpleInOut, testSimpleInOutRaw } from './data-types.test.js';

enum TestEnum {
  A = 'A',
  B = 'B',
  C = 'C',
}

const { dataTypes, schemas } = sequelize.dialect.supports;

describe('DataTypes.ENUM', () => {
  setResetMode('none');

  const vars = beforeEach2(async () => {
    class User extends Model<InferAttributes<User>> {
      declare attr: TestEnum;
    }

    User.init(
      {
        attr: {
          type: DataTypes.ENUM(Object.values(TestEnum)),
          allowNull: false,
        },
      },
      { sequelize },
    );

    await User.sync();

    return { User };
  });

  it('accepts values that are part of the enum', async () => {
    await testSimpleInOut(vars.User, 'attr', TestEnum.A, TestEnum.A);
  });

  it('accepts spaces in ENUM', async () => {
    interface ITestModel extends Model<InferAttributes<ITestModel>> {
      type: 'canon' | 'class s';
    }

    const TestModel = sequelize.define<ITestModel>('TestModel', {
      type: DataTypes.ENUM(['canon', 'class s']),
    });

    await TestModel.sync({ force: true });
    const record = await TestModel.create({ type: 'class s' });
    expect(record.type).to.be.eql('class s');
  });

  it('rejects values not part of the enum', async () => {
    // @ts-expect-error -- 'fail' is not a valid value for this enum.
    await expect(vars.User.create({ attr: 'fail' })).to.be.rejected;
  });

  it(`is deserialized as a string when DataType is not specified`, async () => {
    await testSimpleInOutRaw(vars.User, 'attr', TestEnum.A, TestEnum.A);
  });
});

describe('Synchronization of ENUM columns', () => {
  const columnTypes = {
    ENUM: {
      getType: (values: string[]) => DataTypes.ENUM(values),
      getValue: (value: string): unknown => value,
    },
    ...(dataTypes.ARRAY && {
      'ARRAY(ENUM)': {
        getType: (values: string[]) => DataTypes.ARRAY(DataTypes.ENUM(values)),
        getValue: (value: string): unknown => [value],
      },
    }),
  };

  for (const [name, { getType, getValue }] of Object.entries(columnTypes)) {
    describe(name, () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        mood: unknown;
        fileAccess: unknown;
      }

      function defineUser(schema?: string) {
        return sequelize.define<UserModel>(
          'User',
          {
            mood: getType(['happy', 'sad', 'meh']),
            fileAccess: { type: getType(['read', 'write']), columnName: 'file_access' },
          },
          { schema },
        );
      }

      it('supports repeated syncs, with and without force (#7812)', async () => {
        const User = defineUser();
        await User.sync({ force: true });
        await User.sync({ force: true });
        await User.create({ mood: getValue('happy'), fileAccess: getValue('write') });
        await User.sync();

        const user = await User.findOne({ rejectOnEmpty: true });
        expect(user.mood).to.deep.equal(getValue('happy'));
        expect(user.fileAccess).to.deep.equal(getValue('write'));
      });

      if (schemas) {
        it('supports tables in a schema', async () => {
          await sequelize.createSchema('special_schema');
          const User = defineUser('special_schema');
          await User.sync({ force: true });
          await User.sync();
          await User.bulkCreate([{ mood: getValue('meh'), fileAccess: getValue('read') }]);

          const user = await User.findOne({ rejectOnEmpty: true });
          expect(user.mood).to.deep.equal(getValue('meh'));
          expect(user.fileAccess).to.deep.equal(getValue('read'));
        });
      }

      if (dataTypes.ENUM.namedType) {
        const additions = [
          {
            before: ['happy', 'sad', 'meh'],
            after: ['neutral', 'happy', 'sad', 'ecstatic', 'meh', 'joyful'],
          },
          { before: ['1', '2', '6'], after: ['0', '1', '2', '3', '4', '5', '6', '7'] },
        ];

        for (const { before, after } of additions) {
          it(`adds new values in the right position: ${after.join(', ')}`, async () => {
            await sequelize.define('User', { mood: getType(before) }).sync({ force: true });
            const User = sequelize.define('User', { mood: getType(after) });
            await User.sync();

            const queryInterface = sequelize.queryInterface as PostgresQueryInterface;
            const enums = await queryInterface.pgListEnums(User.table);
            expect(enums.map(({ enum_value }) => enum_value)).to.deep.equal([after]);
          });
        }
      }
    });
  }
});
