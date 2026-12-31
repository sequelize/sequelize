import { sql } from '@sequelize/core';
import { User } from '../_setup.js';

export async function attribute() {
  // #region attribute
  await User.findAll({
    where: sql`${sql.attribute('firstName')} = 'John'`,
  });
  // #endregion attribute

  // #region json-attribute
  await User.findAll({
    where: sql`${sql.attribute('data.registered')} = 'true'`,
  });
  // #endregion json-attribute
}
