import { DataTypes, Model } from '@sequelize/core';
import { sequelize } from './_setup.js';

export function defineModel() {
  // #region index
  class User extends Model {}

  User.init({ username: DataTypes.STRING }, { sequelize });
  // #endregion index
}
