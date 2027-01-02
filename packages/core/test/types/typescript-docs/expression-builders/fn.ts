import { sql } from '@sequelize/core';
import type { User } from '../_setup.js';

export async function fn(user: User) {
  // #region fn
  await user.update({
    username: sql.fn('upper', sql.col('username')),
  });
  // #endregion fn
}
