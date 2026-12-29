import { sql } from '@sequelize/core';
import { sequelize } from '../_setup.js';

export async function list() {
  // #region list
  await sequelize.query(sql`SELECT * FROM users WHERE id IN ${sql.list([1, 2, 3])}`);
  // #endregion list
}
