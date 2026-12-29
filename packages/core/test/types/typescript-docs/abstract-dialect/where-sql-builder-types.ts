import { User } from '../_setup.js';

export async function implicitAnd() {
  // #region implicit-and
  await User.findAll({ where: [{ id: 1 }, { id: 2 }] });
  // #endregion implicit-and

  // #region array-value
  await User.findAll({ where: { id: [1, 2] } });
  // #endregion array-value
}
