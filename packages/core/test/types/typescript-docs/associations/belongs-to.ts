import type {
  BelongsToCreateAssociationMixin,
  BelongsToGetAssociationMixin,
  BelongsToSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
} from '@sequelize/core';
import { Model } from '@sequelize/core';
import { Role } from '../_setup.js';

export function getRole() {
  // #region get-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare getRole: BelongsToGetAssociationMixin<Role>;
  }

  User.belongsTo(Role);
  // #endregion get-association
}

export function setRole() {
  // #region set-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare setRole: BelongsToSetAssociationMixin<Role, Role['id']>;
  }

  User.belongsTo(Role);
  // #endregion set-association
}

export function createRole() {
  // #region create-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare createRole: BelongsToCreateAssociationMixin<Role>;
  }

  User.belongsTo(Role);
  // #endregion create-association
}
