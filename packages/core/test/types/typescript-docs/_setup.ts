import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { Attribute, HasMany, NotNull } from '@sequelize/core/decorators-legacy';
import { sequelize } from '../../support';

export class Task extends Model<InferAttributes<Task>, InferCreationAttributes<Task>> {
  declare id: CreationOptional<number>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare title: string;

  declare userId: CreationOptional<number | null>;
}

export class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<number>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare username: string;

  @HasMany(() => Task, 'userId')
  declare tasks?: NonAttribute<Task[]>;
}

sequelize.addModels([User, Task]);

export { sequelize } from '../../support';
