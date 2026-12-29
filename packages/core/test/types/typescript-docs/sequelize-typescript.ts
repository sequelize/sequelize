import { IsolationLevel, Sequelize } from '@sequelize/core';
import { MySqlDialect } from '@sequelize/mysql';
import { PostgresDialect } from '@sequelize/postgres';
import { User } from './_setup.js';

export function constructorCredentials(database: string, user: string, password: string) {
  // #region constructor-credentials
  // with database, username, and password in the options object
  const sequelize = new Sequelize({ database, user, password, dialect: PostgresDialect });
  // #endregion constructor-credentials
}

export function constructorUrl() {
  // #region constructor-url
  // with url
  const sequelize = new Sequelize({
    dialect: MySqlDialect,
    url: 'mysql://localhost:3306/database',
  });
  // #endregion constructor-url
}

export function constructorOptions() {
  // #region constructor-options
  // option examples
  const sequelize = new Sequelize({
    // the dialect of the database
    // It is a Dialect class exported from the dialect package
    dialect: PostgresDialect,

    database: 'database',
    user: 'username',
    password: 'password',

    // custom host;
    host: 'my.server.tld',
    // for postgres, you can also specify an absolute path to a directory
    // containing a UNIX socket to connect over
    // host: '/sockets/psql_sockets'.

    // custom port;
    port: 5432,

    // disable logging or provide a custom logging function; default: false
    logging: false,

    // disable inserting undefined values as NULL
    // - default: false
    omitNull: true,

    // A flag that defines if connection should be over ssl or not
    // Dialect-dependent, check the dialect documentation
    ssl: true,

    // Specify options, which are used when sequelize.define is called.
    // The following example:
    //   define: { timestamps: false }
    // is basically the same as:
    //   Model.init(attributes, { timestamps: false });
    //   sequelize.define(name, attributes, { timestamps: false });
    // so defining the timestamps for each model will be not necessary
    define: {
      underscored: false,
      freezeTableName: false,
      timestamps: true,
    },

    // similar for sync: you can define this to always force sync for models.
    // This drops the existing tables, including their data, every time you call sequelize.sync()
    sync: { force: true },

    // pool configuration used to pool database connections
    pool: {
      max: 5,
      idle: 30_000,
      acquire: 60_000,
    },

    // isolation level of each transaction
    // defaults to dialect default
    isolationLevel: IsolationLevel.REPEATABLE_READ,
  });
  // #endregion constructor-options
}

export async function managedTransaction(sequelize: Sequelize) {
  // #region transaction
  try {
    await sequelize.transaction(async () => {
      const user = await User.findOne({ where: { username: 'john' }, rejectOnEmpty: true });
      await user.update({ username: 'jane' });
    });

    // By now, the transaction has been committed
  } catch {
    // If the transaction callback threw an error, the transaction has been rolled back
  }
  // #endregion transaction
}

export async function disableClsTransactions() {
  // #region disable-cls-transactions
  const sequelize = new Sequelize({
    dialect: PostgresDialect,
    disableClsTransactions: true,
  });

  await sequelize.transaction(async transaction => {
    // transactions are not automatically passed around anymore, you need to do it yourself:
    const user = await User.findOne({
      where: { username: 'john' },
      rejectOnEmpty: true,
      transaction,
    });
    await user.update({ username: 'jane' }, { transaction });
  });
  // #endregion disable-cls-transactions
}

export async function unmanagedTransaction(sequelize: Sequelize) {
  // #region start-unmanaged-transaction
  const transaction = await sequelize.startUnmanagedTransaction();

  try {
    const user = await User.findOne({
      where: { username: 'john' },
      rejectOnEmpty: true,
      transaction,
    });
    await user.update({ username: 'jane' }, { transaction });
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  await transaction.commit();
  // #endregion start-unmanaged-transaction
}
