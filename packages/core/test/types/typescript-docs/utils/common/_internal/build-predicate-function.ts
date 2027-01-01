import { isNotString } from '@sequelize/utils';

export function filter(values: unknown[]) {
  // #region is-not-string
  // exclude all strings
  values.filter(isNotString);
  // #endregion is-not-string
}
