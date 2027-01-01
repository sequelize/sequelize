import { sql } from '@sequelize/core';

export function jsonPath() {
  // #region key
  sql`${sql.jsonPath(sql.attribute('data'), ['name'])} = '"John"'`;
  // #endregion key

  // #region array-index
  // notice here that 0 is a number, not a string. It will be treated as an array index.
  sql`${sql.jsonPath(sql.attribute('array'), [0])}`;
  // #endregion array-index

  // #region object-key
  // notice here that 0 is a string, not a number. It will be treated as an object key.
  sql`${sql.jsonPath(sql.attribute('object'), ['0'])}`;
  // #endregion object-key
}
