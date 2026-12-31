import type {
  HasManyAddAssociationMixin,
  HasManyAddAssociationsMixin,
  HasManyCountAssociationsMixin,
  HasManyCreateAssociationMixin,
  HasManyGetAssociationsMixin,
  HasManyHasAssociationMixin,
  HasManyHasAssociationsMixin,
  HasManyRemoveAssociationMixin,
  HasManyRemoveAssociationsMixin,
  HasManySetAssociationsMixin,
  InferAttributes,
  InferCreationAttributes,
} from '@sequelize/core';
import { Model } from '@sequelize/core';
import { Role } from '../_setup.js';

export function getRoles() {
  // #region get-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare getRoles: HasManyGetAssociationsMixin<Role>;
  }

  User.hasMany(Role);
  // #endregion get-associations
}

export function setRoles() {
  // #region set-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare setRoles: HasManySetAssociationsMixin<Role, Role['id']>;
  }

  User.hasMany(Role);
  // #endregion set-associations
}

export function addRoles() {
  // #region add-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare addRoles: HasManyAddAssociationsMixin<Role, Role['id']>;
  }

  User.hasMany(Role);
  // #endregion add-associations
}

export function addRole() {
  // #region add-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare addRole: HasManyAddAssociationMixin<Role, Role['id']>;
  }

  User.hasMany(Role);
  // #endregion add-association
}

export function createRole() {
  // #region create-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare createRole: HasManyCreateAssociationMixin<Role>;
  }

  User.hasMany(Role);
  // #endregion create-association
}

export function removeRole() {
  // #region remove-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare removeRole: HasManyRemoveAssociationMixin<Role, Role['id']>;
  }

  User.hasMany(Role);
  // #endregion remove-association
}

export function removeRoles() {
  // #region remove-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare removeRoles: HasManyRemoveAssociationsMixin<Role, Role['id']>;
  }

  User.hasMany(Role);
  // #endregion remove-associations
}

export function hasRole() {
  // #region has-association
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare hasRole: HasManyHasAssociationMixin<Role, Role['id']>;
  }

  User.hasMany(Role);
  // #endregion has-association
}

export function hasRoles() {
  // #region has-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare hasRoles: HasManyHasAssociationsMixin<Role, Role['id']>;
  }

  User.hasMany(Role);
  // #endregion has-associations
}

export function countRoles() {
  // #region count-associations
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare countRoles: HasManyCountAssociationsMixin<Role>;
  }

  User.hasMany(Role);
  // #endregion count-associations
}
