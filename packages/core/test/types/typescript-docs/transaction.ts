import { IsolationLevel, Lock, TransactionType } from '@sequelize/core';
import { sequelize, Task, User } from './_setup.js';

export async function transactionType() {
  // #region transaction-type
  try {
    await sequelize.transaction({ type: TransactionType.EXCLUSIVE }, async transaction => {
      // your queries
    });
    // transaction has been committed. Do something after the commit if required.
  } catch (error) {
    console.error(error);
  }
  // #endregion transaction-type
}

export async function isolationLevel() {
  // #region isolation-level
  try {
    await sequelize.transaction(
      { isolationLevel: IsolationLevel.SERIALIZABLE },
      async transaction => {
        // your queries
      },
    );
    // transaction has been committed. Do something after the commit if required.
  } catch (error) {
    console.error(error);
  }
  // #endregion isolation-level
}

export async function lock() {
  await sequelize.transaction(async transaction => {
    // #region lock-update
    await User.findAll({
      transaction,
      lock: Lock.UPDATE,
    });
    // #endregion lock-update

    // #region lock-of
    await User.findAll({
      include: [Task],
      transaction,
      lock: {
        level: Lock.KEY_SHARE,
        of: User,
      },
    });
    // #endregion lock-of

    // #region skip-locked
    await User.findAll({
      transaction,
      lock: true,
      skipLocked: true,
    });
    // #endregion skip-locked
  });
}
