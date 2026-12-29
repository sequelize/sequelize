import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { Attribute, HasMany, HasOne, NotNull } from '@sequelize/core/decorators-legacy';
import { sequelize } from '../../support.js';

export class Profile extends Model<InferAttributes<Profile>, InferCreationAttributes<Profile>> {
  declare id: CreationOptional<number>;
  declare userId: CreationOptional<number>;
}

export class Project extends Model<InferAttributes<Project>, InferCreationAttributes<Project>> {
  declare id: CreationOptional<number>;
}

export class Role extends Model<InferAttributes<Role>, InferCreationAttributes<Role>> {
  declare id: CreationOptional<number>;
}

export class UserRole extends Model<InferAttributes<UserRole>, InferCreationAttributes<UserRole>> {
  declare id: CreationOptional<number>;
}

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

  declare password: CreationOptional<string | null>;

  @HasOne(() => Profile, 'userId')
  declare profile?: NonAttribute<Profile>;

  @HasMany(() => Task, 'userId')
  declare tasks?: NonAttribute<Task[]>;
}

sequelize.addModels([Profile, Project, Role, Task, User, UserRole]);

export { sequelize } from '../../support.js';
