import { localizedStringComparator, SortDirection } from '@sequelize/utils';

export function sort(names: string[]) {
  // #region sort-direction
  names.sort(localizedStringComparator('en', SortDirection.DESC));
  // #endregion sort-direction
}
