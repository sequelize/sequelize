import { sequelize } from '../_setup.js';

const { queryGenerator } = sequelize;

export function mainAlias() {
  // #region main-alias
  const where = { name: 'foo' };
  // #endregion main-alias
}

export function escapeList() {
  // #region escape-list
  queryGenerator.escapeList([1, 2, 3]); // '(1, 2, 3)'
  // #endregion escape-list
}

export function generateCountAllQuery() {
  // #region generate-count-all-query
  const subQuery = `SELECT * FROM "Users" WHERE "active" = true`;
  const countQuery = queryGenerator.generateCountAllQuery(subQuery);
  // SELECT COUNT(*) AS count FROM (SELECT * FROM "Users" WHERE "active" = true) AS Z
  // (Oracle)
  // SELECT COUNT(*) AS count FROM (SELECT * FROM "Users" WHERE "active" = true) Z
  // #endregion generate-count-all-query
}
