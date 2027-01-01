import { sql } from '@sequelize/core';
import { sequelize } from '../_setup.js';

export async function identifier() {
  // #region identifier
  await sequelize.query(sql`SELECT * FROM users WHERE ${sql.identifier('firstName')} = 'John'`);
  // #endregion identifier
}
