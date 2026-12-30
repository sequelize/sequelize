import { DataTypes, Model } from '@sequelize/core';
import { sequelize } from './_setup.js';

export function init() {
  class Project extends Model {}

  // #region init
  Project.init(
    {
      columnA: {
        type: DataTypes.STRING,
        validate: {
          is: /^[a-z]+$/i, // will only allow letters
          len: [2, 23], // only allow values between 2 and 23 characters
          isIn: {
            args: [['en', 'zh']],
            msg: 'Must be English or Chinese',
          },
        },
        columnName: 'column_a',
        // Other attribute options here
      },
      columnB: DataTypes.STRING,
      columnC: 'MY VERY OWN COLUMN TYPE',
    },
    { sequelize },
  );

  // The model is now also available under the class name
  sequelize.models.get('Project');
  // #endregion init
}
