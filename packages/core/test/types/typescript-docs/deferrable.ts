import { ConstraintChecking, DataTypes, Deferrable, Model } from '@sequelize/core';
import { sequelize, User } from './_setup.js';

export function deferrable() {
  // #region deferrable
  class Task extends Model {}

  Task.init(
    {
      userId: {
        type: DataTypes.INTEGER,
        references: {
          model: User,
          key: 'id',
          deferrable: Deferrable.INITIALLY_IMMEDIATE,
        },
      },
    },
    { sequelize },
  );
  // #endregion deferrable
}

export async function constraintChecking() {
  // #region constraint-checking
  await sequelize.transaction(
    { constraintChecking: ConstraintChecking.DEFERRED },
    async transaction => {
      // your queries
    },
  );
  // #endregion constraint-checking
}
