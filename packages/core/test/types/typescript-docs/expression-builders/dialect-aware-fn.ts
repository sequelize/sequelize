import { DataTypes, sql } from '@sequelize/core';
import { sequelize } from '../_setup.js';

export function asJavaScript() {
  // #region as-java-script
  const User = sequelize.define('User', {
    uuid: {
      type: DataTypes.UUID,
      defaultValue: sql.uuidV4.asJavaScript,
    },
  });
  // #endregion as-java-script
}
