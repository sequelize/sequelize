import { pojo } from '@sequelize/utils';

export function createPojo() {
  // #region pojo
  const obj = pojo({ a: 1 });
  console.log(Object.getPrototypeOf(obj)); // null

  const obj2 = pojo();
  console.log(Object.getPrototypeOf(obj2)); // null
  // #endregion pojo
}
