import { DataTypes, QueryTypes, Sequelize, sql } from '@sequelize/core';
import { PostgresDialect } from '@sequelize/postgres';
import type { User } from './_setup.js';

export function create() {
  // #region create
  const sequelize = new Sequelize({ dialect: PostgresDialect });
  // #endregion create
}

export async function fn(user: User) {
  // #region fn
  await user.update({
    username: sql.fn('upper', sql.col('username')),
  });
  // #endregion fn
}

export function define(sequelize: Sequelize) {
  // #region define
  const MyModel = sequelize.define('MyModel', {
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
  });

  // The model is now also available under the name given to define
  sequelize.models.get('MyModel');
  // #endregion define
}

export async function query(sequelize: Sequelize) {
  // #region query
  // Raw query - use array destructuring
  const [results, metadata] = await sequelize.query('SELECT * FROM users');

  // SELECT query - no destructuring
  const users = await sequelize.query('SELECT * FROM users', { type: QueryTypes.SELECT });
  // #endregion query
}
