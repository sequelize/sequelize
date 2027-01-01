import { getSynchronizedTypeKeys } from '@sequelize/utils';

type Db2Module = object;

// #region get-synchronized-type-keys
interface Db2DialectOptions {
  db2Module?: Db2Module;
}

const DIALECT_OPTION_NAMES = getSynchronizedTypeKeys<Db2DialectOptions>({
  // if a key is missing, TypeScript will throw an error
  db2Module: undefined,
});
// Output is ['db2Module']
// #endregion get-synchronized-type-keys
