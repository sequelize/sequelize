import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { Attribute, HasMany, NotNull, PrimaryKey } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

const dialectName = sequelize.dialect.name;

describe('separate include on a binary key', () => {
  // binary keys do not work reliably in db2, see "hasAssociations with binary key" in belongs-to-many.test.js
  // Snowflake does not map BLOB to BINARY or support BLOB literals yet.
  if (['db2', 'snowflake'].includes(dialectName)) {
    return;
  }

  setResetMode('destroy');

  const binaryKeyType = ['mysql', 'mariadb'].includes(dialectName)
    ? 'BINARY(16)'
    : ['oracle', 'ibmi'].includes(dialectName)
      ? DataTypes.STRING(16, true)
      : DataTypes.BLOB('tiny');

  const vars = beforeAll2(async () => {
    class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
      @Attribute({ type: binaryKeyType })
      @PrimaryKey
      declare id: Buffer;

      @Attribute(DataTypes.STRING)
      @NotNull
      declare name: string;

      @HasMany(() => Task, 'userId')
      declare tasks?: NonAttribute<Task[]>;
    }

    class Task extends Model<InferAttributes<Task>, InferCreationAttributes<Task>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      @NotNull
      declare title: string;

      @Attribute({ type: binaryKeyType })
      @NotNull
      declare userId: Buffer;
    }

    sequelize.addModels([User, Task]);
    await sequelize.sync({ force: true });

    return { User, Task };
  });

  it('assigns the associated rows to their source instance', async () => {
    const { User, Task } = vars;
    const aliceId = Buffer.alloc(16, 1);
    const bobId = Buffer.alloc(16, 2);
    await User.bulkCreate([
      { id: aliceId, name: 'alice' },
      { id: bobId, name: 'bob' },
      { id: Buffer.alloc(16, 3), name: 'carol' },
    ]);
    await Task.bulkCreate([
      { title: 'alice 1', userId: aliceId },
      { title: 'bob 1', userId: bobId },
      { title: 'alice 2', userId: aliceId },
    ]);

    const users = await User.findAll({
      include: [{ association: 'tasks', separate: true, order: ['title'] }],
      order: ['name'],
    });

    expect(users.map(user => user.tasks!.map(task => task.title))).to.deep.equal([
      ['alice 1', 'alice 2'],
      ['bob 1'],
      [],
    ]);
  });
});
