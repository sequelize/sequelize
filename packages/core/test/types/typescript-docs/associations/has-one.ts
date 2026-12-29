import type {
  HasOneCreateAssociationMixin,
  HasOneGetAssociationMixin,
  HasOneSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
} from '@sequelize/core';
import { Model } from '@sequelize/core';
import { Role } from '../_setup.js';

export function getRole() {
  // #region get-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare getRole: HasOneGetAssociationMixin<Role>;
  }

  User.hasOne(Role);
  // #endregion get-association
}

export function setRole() {
  // #region set-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare setRole: HasOneSetAssociationMixin<Role, Role['id']>;
  }

  User.hasOne(Role);
  // #endregion set-association
}

export function createRole() {
  // #region create-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare createRole: HasOneCreateAssociationMixin<Role>;
  }

  User.hasOne(Role);
  // #endregion create-association
}
