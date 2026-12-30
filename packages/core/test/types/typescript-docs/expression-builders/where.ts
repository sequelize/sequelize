import { Op, sql } from '@sequelize/core';
import { sequelize } from '../_setup.js';

export async function where() {
  // #region where-options
  sql.where({ id: 1 });
  // #endregion where-options

  // #region operator-options
  sql.where(sql.col('id'), { [Op.eq]: 1 });
  // #endregion operator-options

  // #region operator
  sql.where(sql.col('id'), Op.eq, 1);
  // #endregion operator

  // #region attribute
  sql.where(sql.attribute('id'), { [Op.eq]: 1 });
  sql.where(sql.attribute('id'), {
    [Op.or]: {
      [Op.eq]: 1,
      [Op.gt]: 10,
    },
  });
  // #endregion attribute

  // #region sql
  await sequelize.query(sql`
    SELECT * FROM users WHERE ${sql.where({ id: 1 })};
  `);
  // #endregion sql

  // #region column
  // Using a column name as the left operand.
  // Equal to: WHERE first_name = 'Lily'
  sql.where(sql.col('first_name'), Op.eq, 'Lily');
  // #endregion column

  // #region fn
  // Using a SQL function on the left operand.
  // Equal to: WHERE LOWER(first_name) = 'lily'
  sql.where(sql.fn('LOWER', sql.col('first_name')), Op.eq, 'lily');
  // #endregion fn

  // #region literal
  // Using raw SQL as the left operand.
  // Equal to: WHERE 'Lily' = 'Lily'
  sql.where(sql.literal(`'Lily'`), Op.eq, 'Lily');
  // #endregion literal
}
