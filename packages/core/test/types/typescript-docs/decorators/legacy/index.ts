import { DataTypes, Model } from '@sequelize/core';
import { Attribute, NotNull } from '@sequelize/core/decorators-legacy';

export function decorators() {
  // #region decorators
  class User extends Model {
    @Attribute(DataTypes.STRING)
    @NotNull
    declare username: string;
  }
  // #endregion decorators
}
