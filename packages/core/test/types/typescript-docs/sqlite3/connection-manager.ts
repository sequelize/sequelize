import { Sequelize } from '@sequelize/core';
import { OPEN_CREATE, OPEN_READWRITE, SqliteDialect } from '@sequelize/sqlite3';

export function mode() {
  // #region mode
  new Sequelize({
    dialect: SqliteDialect,
    storage: 'db.sqlite',
    mode: OPEN_CREATE | OPEN_READWRITE,
  });
  // #endregion mode
}
