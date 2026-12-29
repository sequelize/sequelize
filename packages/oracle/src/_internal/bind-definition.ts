import type oracledb from 'oracledb';

const ORACLEDB_CONSTANT_NAMES = [
  'BIND_IN',
  'BIND_INOUT',
  'BIND_OUT',
  'BLOB',
  'BUFFER',
  'CLOB',
  'CURSOR',
  'DATE',
  'DB_TYPE_BFILE',
  'DB_TYPE_BINARY_DOUBLE',
  'DB_TYPE_BINARY_FLOAT',
  'DB_TYPE_BINARY_INTEGER',
  'DB_TYPE_BLOB',
  'DB_TYPE_BOOLEAN',
  'DB_TYPE_CHAR',
  'DB_TYPE_CLOB',
  'DB_TYPE_CURSOR',
  'DB_TYPE_DATE',
  'DB_TYPE_INTERVAL_DS',
  'DB_TYPE_INTERVAL_YM',
  'DB_TYPE_JSON',
  'DB_TYPE_LONG',
  'DB_TYPE_LONG_NVARCHAR',
  'DB_TYPE_LONG_RAW',
  'DB_TYPE_NCHAR',
  'DB_TYPE_NCLOB',
  'DB_TYPE_NUMBER',
  'DB_TYPE_NVARCHAR',
  'DB_TYPE_OBJECT',
  'DB_TYPE_RAW',
  'DB_TYPE_ROWID',
  'DB_TYPE_TIMESTAMP',
  'DB_TYPE_TIMESTAMP_LTZ',
  'DB_TYPE_TIMESTAMP_TZ',
  'DB_TYPE_VARCHAR',
  'DB_TYPE_VECTOR',
  'DB_TYPE_XMLTYPE',
  'NCLOB',
  'NUMBER',
  'STRING',
] as const;

type OracledbConstantName = (typeof ORACLEDB_CONSTANT_NAMES)[number];

export type OracledbConstants = { readonly [Name in OracledbConstantName]: Name };

/**
 * Stands in for the driver when a query is generated, so the driver is only needed to execute it.
 * {@link toDriverBindDefinition} replaces the names with the values of the driver.
 */
export const ORACLEDB_CONSTANTS = Object.freeze(
  Object.fromEntries(ORACLEDB_CONSTANT_NAMES.map(name => [name, name])),
) as OracledbConstants;

function toDriverValue(lib: typeof oracledb, value: unknown): any {
  return typeof value === 'string' && Object.hasOwn(ORACLEDB_CONSTANTS, value)
    ? lib[value as OracledbConstantName]
    : value;
}

export function toDriverBindDefinition(
  lib: typeof oracledb,
  definition: object,
): oracledb.BindDefinition {
  const driverDefinition: Record<string, unknown> = { ...definition };
  for (const key of ['dir', 'type']) {
    if (key in driverDefinition) {
      driverDefinition[key] = toDriverValue(lib, driverDefinition[key]);
    }
  }

  return driverDefinition;
}
