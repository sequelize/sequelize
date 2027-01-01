import type { CreationOptional, InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { Attribute, HasMany, Unique } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../../support';

describe('Model.bulkCreate with updateOnDuplicate', () => {
  const { dialect } = sequelize;
  if (!dialect.supports.inserts.updateOnDuplicate) {
    return;
  }

  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    class Email extends Model<InferAttributes<Email>, InferCreationAttributes<Email>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      declare address: string;

      declare userId: number | null;
    }

    class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      @Unique
      declare name: string;

      @Attribute(DataTypes.INTEGER)
      declare age: number;

      @HasMany(() => Email, 'userId')
      declare emails?: Array<{ id?: number; address: string }>;
    }

    sequelize.addModels([User, Email]);
    await sequelize.sync({ force: true });

    return { Email, User };
  });

  async function getIds() {
    const users = await vars.User.findAll();

    return new Map(users.map(user => [user.name, user.id]));
  }

  for (const [description, age] of [
    ['updated a row', 20],
    ['found a row that already had the same values', 30],
  ] as const) {
    it(`does not set the primary key of a different row if the database ${description}`, async () => {
      const { User } = vars;
      await User.create({ name: 'Bob', age });

      const users = await User.bulkCreate(
        [
          { name: 'Alice', age: 30 },
          { name: 'Bob', age: 30 },
          { name: 'Carol', age: 30 },
        ],
        { updateOnDuplicate: ['age'] },
      );

      const ids = await getIds();
      expect(ids.size).to.equal(3);
      for (const user of users) {
        expect(user.id).to.be.oneOf([null, ids.get(user.name)]);
      }
    });
  }

  if (dialect.name === 'mariadb') {
    return;
  }

  it('sets the generated primary keys if the database inserted every record', async () => {
    const { Email, User } = vars;

    const users = await User.bulkCreate(
      [
        { name: 'Alice', age: 30, emails: [{ address: 'alice@example.com' }] },
        { name: 'Bob', age: 30, emails: [{ address: 'bob@example.com' }] },
      ],
      { updateOnDuplicate: ['age'], include: ['emails'] },
    );

    const ids = await getIds();
    expect(users.map(user => user.id)).to.deep.equal([ids.get('Alice'), ids.get('Bob')]);

    const emails = await Email.findAll({ order: ['address'] });
    expect(emails.map(email => email.userId)).to.deep.equal([ids.get('Alice'), ids.get('Bob')]);
  });
});
