import { DataTypes, Model, Sequelize } from '@sequelize/core';
import { MySqlDialect } from '@sequelize/mysql';

const sequelize = new Sequelize({ dialect: MySqlDialect });

/**
 * Test for isIn/notIn validation - should accept any[]
 */
class ValidatedUser extends Model {}

ValidatedUser.init(
  {
    name: {
      type: DataTypes.STRING,
      validate: {
        isIn: [['first', 1, null]],
      },
    },
    email: {
      type: DataTypes.STRING,
      validate: {
        notIn: [['second', 2, null]],
      },
    },
  },
  { sequelize },
);

class UserWithUUID extends Model {}

UserWithUUID.init(
  {
    uuidV4: {
      type: DataTypes.STRING,
      validate: {
        isUUID: 4,
      },
    },
    uuidAny: {
      type: DataTypes.STRING,
      validate: {
        isUUID: 'all',
      },
    },
    uuidWithMessage: {
      type: DataTypes.STRING,
      validate: {
        isUUID: { msg: 'Must be a valid UUID', args: 'all' },
      },
    },
  },
  { sequelize },
);

class UserWithUrl extends Model {}

UserWithUrl.init(
  {
    website: {
      type: DataTypes.STRING,
      validate: {
        isUrl: { require_protocol: true, host_whitelist: ['example.com'] },
      },
    },
    homepage: {
      type: DataTypes.STRING,
      validate: {
        isUrl: { msg: 'Must be a valid URL', args: { require_tld: false } },
      },
    },
    blog: {
      type: DataTypes.STRING,
      validate: {
        // @ts-expect-error -- options next to msg must go in args
        isUrl: { msg: 'Must be a valid URL', require_protocol: true },
      },
    },
  },
  { sequelize },
);

class UserWithEmail extends Model {}

UserWithEmail.init(
  {
    email: {
      type: DataTypes.STRING,
      validate: {
        isEmail: { allow_display_name: true },
      },
    },
    workEmail: {
      type: DataTypes.STRING,
      validate: {
        isEmail: { msg: 'Must be a valid email', args: { host_whitelist: ['example.com'] } },
      },
    },
    personalEmail: {
      type: DataTypes.STRING,
      validate: {
        // @ts-expect-error -- options next to msg must go in args
        isEmail: { msg: 'Must be a valid email', allow_display_name: true },
      },
    },
  },
  { sequelize },
);
