import { sql } from '@sequelize/core';

export function literal(table: string, column: string, value: string) {
  // #region sql
  sql`SELECT * FROM ${sql.identifier(table)} WHERE ${sql.identifier(column)} = ${value}`;
  // #endregion sql
}
