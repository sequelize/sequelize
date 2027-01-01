import type { InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { Model } from '@sequelize/core';
import { Table } from '@sequelize/core/decorators-legacy';

export function table() {
  // #region table
  @Table({
    tableName: 'users',
    timestamps: false,
  })
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {}
  // #endregion table
}
