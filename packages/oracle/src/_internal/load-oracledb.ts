import type oracledb from 'oracledb';

let driver: Promise<typeof oracledb> | undefined;

export async function loadOracledb(): Promise<typeof oracledb> {
  driver ??= import('oracledb').then(({ default: lib }) => {
    lib.fetchAsString = [lib.CLOB];
    lib.fetchAsBuffer = [lib.BLOB];

    return lib;
  });

  return driver;
}
