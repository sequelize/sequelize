import type { Nullish } from '@sequelize/utils';
import { getSynchronizedTypeKeys } from '@sequelize/utils';
import type { Class } from 'type-fest';
import type { AbstractDialect } from './abstract-dialect/dialect.js';
import type { Logging, ModelOptions, ModelStatic } from './model.js';
import type { SequelizeHooks } from './sequelize-typescript.js';
import type {
  DefaultSetOptions,
  QueryOptions,
  ReplicationOptions,
  RetryOptions,
  SyncOptions,
} from './sequelize.js';
import type { PoolOptions } from './sequelize.types.js';
import type { IsolationLevel, TransactionNestMode, TransactionType } from './transaction.js';

export const PERSISTED_SEQUELIZE_OPTIONS = getSynchronizedTypeKeys<
  PersistedSequelizeOptions<AbstractDialect>
>({
  benchmark: undefined,
  defaultTimestampPrecision: undefined,
  defaultTransactionNestMode: undefined,
  define: undefined,
  disableClsTransactions: undefined,
  isolationLevel: undefined,
  keepDefaultTimezone: undefined,
  keepExplicitDefaultSchema: undefined,
  logQueryParameters: undefined,
  logging: undefined,
  minifyAliases: undefined,
  noTypeValidation: undefined,
  nullJsonStringification: undefined,
  omitNull: undefined,
  prependSearchPath: undefined,
  query: undefined,
  quoteIdentifiers: undefined,
  replication: undefined,
  retry: undefined,
  schema: undefined,
  set: undefined,
  sync: undefined,
  timezone: undefined,
  transactionType: undefined,
});

/**
 * The options that are accessible via {@link Sequelize#options}.
 */
export interface PersistedSequelizeOptions<Dialect extends AbstractDialect> extends Logging {
  /**
   * The precision for the `createdAt`/`updatedAt`/`deletedAt` DATETIME columns that Sequelize adds to models.
   * Can be a number between 0 and 6, or null to use the default precision of the database. Defaults to 6.
   *
   * @default 6
   */
  defaultTimestampPrecision?: number | null;

  /**
   * How nested transaction blocks behave by default.
   * See {@link ManagedTransactionOptions#nestMode} for more information.
   *
   * @default TransactionNestMode.reuse
   */
  defaultTransactionNestMode?: TransactionNestMode;

  /**
   * Default options for model definitions. See Model.init.
   */
  define?: Omit<ModelOptions, 'name' | 'modelName' | 'tableName'>;

  /**
   * Disable the use of AsyncLocalStorage to automatically pass transactions started by {@link Sequelize#transaction}.
   * You will need to pass transactions around manually if you disable this.
   */
  disableClsTransactions?: boolean;

  /**
   * Set the default transaction isolation level.
   * If not set, does not change the database's default transaction isolation level.
   */
  isolationLevel?: IsolationLevel | undefined;

  /**
   * Set to `true` to keep the time zone that the database server gives to new connections,
   * instead of setting it to the `timezone` option.
   *
   * Sequelize still uses the `timezone` option to write and read dates. If the time zone of the server is different,
   * columns such as `TIMESTAMP` in MySQL and MariaDB contain another instant than the one you wrote.
   *
   * @default false
   */
  keepDefaultTimezone?: boolean;

  /**
   * By default, a schema equal to the dialect's default schema is omitted from generated SQL,
   * so that the table resolves through the connection's search path.
   *
   * Set to `true` to keep the schema in generated SQL whenever it was specified explicitly
   * (in the model's `schema` option, `Model.withSchema`, a table identifier, or the `schema` option of Sequelize),
   * even if it is the default schema.
   * Tables without an explicit schema are still unqualified and resolve through the search path.
   *
   * This is useful when the search path does not start with the default schema,
   * e.g. a schema-per-tenant setup where the tenant schema comes first.
   *
   * @default false
   */
  keepExplicitDefaultSchema?: boolean;

  /**
   * Set to `true` to show bind parameters in log.
   *
   * @default false
   */
  logQueryParameters?: boolean;

  /**
   * Whether to shorten the aliases that Sequelize generates in SELECT queries.
   *
   * Databases limit the length of aliases, and nested includes can exceed that limit.
   * PostgreSQL (63 bytes), MySQL and MariaDB (256 characters) then return incomplete results without an error.
   * SQL Server, Oracle, DB2 and IBM i (128) and Snowflake (255) have a limit as well.
   *
   * Sequelize restores the original names in the results. Raw SQL is not changed,
   * so a {@link @sequelize/core!sql.literal} cannot refer to the original name of a shortened alias.
   *
   * @default false
   */
  minifyAliases?: boolean;

  /**
   * Disable built in type validators on insert and update, e.g. don't validate that arguments passed to integer
   * fields are integer-like.
   *
   * @default false
   */
  noTypeValidation?: boolean;

  /**
   * When representing the JavaScript null primitive in a JSON column, Sequelize can
   * use either the SQL NULL value, or a JSON 'null'.
   *
   * Set this to "json" if you want the null to be stored as a JSON 'null'.
   * Set this to "sql" if you want the null to be stored as the SQL NULL value.
   * Set this to "explicit" if you don't want Sequelize to make any assumptions.
   * This means that you won't be able to use the JavaScript null primitive as the top level value of a JSON column,
   * you will have to use {@link @sequelize/core!SQL_NULL} or {@link @sequelize/core!JSON_NULL} instead.
   *
   * This only impacts serialization when inserting or updating values.
   * Comparing always requires to be explicit.
   *
   * Read more: https://sequelize.org/docs/v7/querying/json/
   *
   * @default json
   */
  nullJsonStringification?: 'explicit' | 'json' | 'sql';

  /**
   * A flag that defines if null values should be passed to SQL queries or not.
   *
   * @default false
   */
  omitNull?: boolean;

  // TODO [>7]: remove this option
  prependSearchPath?: boolean | undefined;

  /**
   * Default options for sequelize.query
   */
  query?: QueryOptions;

  /**
   * Set to `false` to make table names and attributes case-insensitive on Postgres and skip double quoting of
   * them.
   *
   * @default true
   */
  quoteIdentifiers?: boolean;

  /**
   * Use read / write replication. To enable replication, pass an object, with two properties, read and write.
   * Write should be an object (a single server for handling writes), and read an array of object (several
   * servers to handle reads). Each read/write server can have the following properties: `host`, `port`,
   * `username`, `password`, `database`.  Connection strings can be used instead of objects.
   *
   * @default false
   */
  replication?: ReplicationOptions<Dialect> | false | Nullish;

  retry?: RetryOptions;

  /**
   * If defined, the connection will use the provided schema instead of the default ("public").
   */
  schema?: string;

  /**
   * Default options for sequelize.set
   */
  set?: DefaultSetOptions;

  /**
   * Default options for sequelize.sync
   */
  sync?: SyncOptions;

  /**
   * The timezone used when converting a date from the database into a JavaScript date. The timezone is also
   * used to SET TIMEZONE when connecting to the server, to ensure that the result of NOW, CURRENT_TIMESTAMP
   * and other time related functions have in the right timezone. For best cross platform performance use the
   * format
   * +/-HH:MM. Will also accept string versions of timezones supported by Intl.Locale (e.g. 'America/Los_Angeles');
   * this is useful to capture daylight savings time changes.
   *
   * @default '+00:00'
   */
  timezone?: string;

  /**
   * Set the default transaction type. See Sequelize.Transaction.TYPES for possible options. Sqlite only.
   *
   * @default 'DEFERRED'
   */
  transactionType?: TransactionType;
}

export const EPHEMERAL_SEQUELIZE_OPTIONS = getSynchronizedTypeKeys<
  EphemeralSequelizeOptions<AbstractDialect>
>({
  databaseVersion: undefined,
  dialect: undefined,
  hooks: undefined,
  models: undefined,
  pool: undefined,
  url: undefined,
});

/**
 * Sequelize options that are not persisted in the Sequelize instance.
 */
export interface EphemeralSequelizeOptions<Dialect extends AbstractDialect> {
  /**
   * The version of the Database Sequelize will connect to.
   * If unspecified, or set to 0, Sequelize will retrieve it during its first connection to the Database.
   */
  databaseVersion?: string;

  /**
   * The dialect of the database you are connecting to. Pass the Dialect class exported by the dialect package.
   */
  dialect: Class<Dialect>;

  /**
   * Sets global permanent hooks.
   */
  hooks?: Partial<SequelizeHooks<Dialect>>;

  /**
   * A list of models to load and init.
   *
   * This option is only useful if you created your models using decorators.
   * Models created using {@link Model.init} or {@link Sequelize#define} don't need to be specified in this option.
   *
   * Use {@link @sequelize/core!importModels} to load models dynamically:
   *
   * @example
   * ```ts #models
   * new Sequelize({
   *   dialect: PostgresDialect,
   *   models: [User],
   * });
   * ```
   *
   * @example
   * ```ts #import-models +imports
   * import { importModels, Sequelize } from '@sequelize/core';
   * import { PostgresDialect } from '@sequelize/postgres';
   *
   * new Sequelize({
   *   dialect: PostgresDialect,
   *   models: await importModels(`${import.meta.dirname}/*.model.ts`),
   * });
   * ```
   */
  models?: ModelStatic[];

  /**
   * Connection pool options
   */
  pool?: PoolOptions<Dialect> | undefined;

  /**
   * The connection URL.
   * If other connection options are set, they will override the values set in this URL.
   */
  url?: string | undefined;
}
