import { isPlainObject, pojo } from '@sequelize/utils';

export function plainObject() {
  // #region is-plain-object
  isPlainObject({ a: 1 }); // true
  isPlainObject(pojo()); // true
  isPlainObject(new Date()); // false
  // #endregion is-plain-object
}
