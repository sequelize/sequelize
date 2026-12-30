import { importModels, Sequelize } from '@sequelize/core';
import { PostgresDialect } from '@sequelize/postgres';
import { User } from './_setup.js';

export async function models() {
  // #region models
  new Sequelize({
    dialect: PostgresDialect,
    models: [User],
  });
  // #endregion models

  // #region import-models
  new Sequelize({
    dialect: PostgresDialect,
    models: await importModels(`${import.meta.dirname}/*.model.ts`),
  });
  // #endregion import-models
}
