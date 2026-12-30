import { registerHooks } from 'node:module';

const DIALECT_DRIVERS = {
  'better-sqlite3': ['better-sqlite3'],
  db2: ['ibm_db'],
  ibmi: ['odbc'],
  mariadb: ['mariadb'],
  mssql: ['tedious'],
  mysql: ['mysql2'],
  'node-sqlite': [],
  oracle: ['oracledb'],
  postgres: ['pg'],
  'postgres-native': ['pg', 'pg-native'],
  snowflake: ['snowflake-sdk'],
  sqlite3: ['sqlite3'],
};

export function blockDrivers(allowedDialect) {
  const blockedDrivers = new Set(Object.values(DIALECT_DRIVERS).flat());
  for (const driver of DIALECT_DRIVERS[allowedDialect] ?? []) {
    blockedDrivers.delete(driver);
  }

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (blockedDrivers.has(specifier.split('/')[0])) {
        throw new Error(
          allowedDialect
            ? `The integration tests of ${allowedDialect} must not load the driver "${specifier}" of another dialect.`
            : `The unit tests of @sequelize/core must not load the database driver "${specifier}". Move the test to the package of the dialect.`,
        );
      }

      return nextResolve(specifier, context);
    },
  });
}
