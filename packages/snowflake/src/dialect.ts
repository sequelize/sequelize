import type { Sequelize } from '@sequelize/core';
import { AbstractDialect } from '@sequelize/core';
import {
  parseUtcOffset,
  wallClockToDate,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/dayjs.js';
import { createUnspecifiedOrderedBindCollector } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/sql.js';
import { getSynchronizedTypeKeys } from '@sequelize/utils';
import * as DataTypes from './_internal/data-types-overrides.js';
import type { SnowflakeConnectionOptions, SnowflakeSdkModule } from './connection-manager.js';
import { SnowflakeConnectionManager } from './connection-manager.js';
import { SnowflakeQueryGenerator } from './query-generator.js';
import { SnowflakeQueryInterface } from './query-interface.js';
import { SnowflakeQuery } from './query.js';

export interface SnowflakeDialectOptions {
  /**
   * Show warnings if there are any when executing a query
   */
  showWarnings?: boolean | undefined;

  /**
   * The snowflake-sdk library to use.
   * If not provided, the snowflake-sdk npm library will be used.
   * Must be compatible with the snowflake-sdk npm library API.
   *
   * Using this option should only be considered as a last resort,
   * as the Sequelize team cannot guarantee its compatibility.
   */
  snowflakeSdkModule?: SnowflakeSdkModule;
}

const DIALECT_OPTION_NAMES = getSynchronizedTypeKeys<SnowflakeDialectOptions>({
  showWarnings: undefined,
  snowflakeSdkModule: undefined,
});

const CONNECTION_OPTION_NAMES = getSynchronizedTypeKeys<SnowflakeConnectionOptions>({
  accessUrl: undefined,
  account: undefined,
  application: undefined,
  arrayBindingThreshold: undefined,
  authenticator: undefined,
  browserActionTimeout: undefined,
  browserRedirectPort: undefined,
  browserResponseRenderer: undefined,
  clientConfigFile: undefined,
  clientRequestMFAToken: undefined,
  clientSessionKeepAlive: undefined,
  clientSessionKeepAliveHeartbeatFrequency: undefined,
  clientStoreTemporaryCredential: undefined,
  certRevocationCheckMode: undefined,
  credentialCacheDir: undefined,
  crlAllowCertificatesWithoutCrlURL: undefined,
  crlInMemoryCache: undefined,
  crlOnDiskCache: undefined,
  database: undefined,
  disableConsoleLogin: undefined,
  disableQueryContextCache: undefined,
  disableSamlURLCheck: undefined,
  forceStageBindError: undefined,
  gcsUseDownscopedCredential: undefined,
  host: undefined,
  includeRetryReason: undefined,
  noProxy: undefined,
  oauthAuthorizationUrl: undefined,
  oauthChallengeMethod: undefined,
  oauthClientId: undefined,
  oauthClientSecret: undefined,
  oauthEnableSingleUseRefreshTokens: undefined,
  oauthRedirectUri: undefined,
  oauthScope: undefined,
  oauthTokenRequestUrl: undefined,
  openExternalBrowserCallback: undefined,
  passcode: undefined,
  passcodeInPassword: undefined,
  password: undefined,
  proxyHost: undefined,
  proxyPort: undefined,
  proxyProtocol: undefined,
  proxyUser: undefined,
  proxyPassword: undefined,
  privateKey: undefined,
  privateKeyPass: undefined,
  privateKeyPath: undefined,
  queryTag: undefined,
  resultPrefetch: undefined,
  rowStreamHighWaterMark: undefined,
  retryTimeout: undefined,
  role: undefined,
  sfRetryMaxLoginRetries: undefined,
  serviceName: undefined,
  serverSessionKeepAlive: undefined,
  timeout: undefined,
  token: undefined,
  tokenFilePath: undefined,
  useConnectionConfigProxyForOCSP: undefined,
  username: undefined,
  validateDefaultParameters: undefined,
  warehouse: undefined,
  workloadIdentityAwsUseOutboundToken: undefined,
  workloadIdentityAzureClientId: undefined,
  workloadIdentityAzureEntraIdResource: undefined,
  workloadIdentityHost: undefined,
  workloadIdentityImpersonationPath: undefined,
  workloadIdentityProvider: undefined,
});

export class SnowflakeDialect extends AbstractDialect<
  SnowflakeDialectOptions,
  SnowflakeConnectionOptions
> {
  static supports = AbstractDialect.extendSupport({
    // snowflake-sdk sends each statement as its own request
    concurrentQueriesPerConnection: true,
    maxTableAliasLength: 255,
    'VALUES ()': true,
    'LIMIT ON UPDATE': true,
    lock: true,
    forShare: 'LOCK IN SHARE MODE',
    savepoints: false,
    isolationLevels: false,
    settingIsolationLevelDuringTransaction: false,
    inserts: {
      ignoreDuplicates: ' IGNORE',
      // disable for now, but could be enable by approach below
      // https://stackoverflow.com/questions/54828745/how-to-migrate-on-conflict-do-nothing-from-postgresql-to-snowflake
      // updateOnDuplicate: true
    },
    index: {
      collate: false,
      length: true,
      parser: true,
      type: true,
      using: 1,
    },
    constraints: {
      deferrable: true,
      check: false,
      removeOptions: { cascade: true },
    },
    indexViaAlter: true,
    indexHints: true,
    upserts: false,
    schemas: true,
    multiDatabases: true,
    dataTypes: {
      COLLATE_BINARY: true,
    },
    REGEXP: true,
    doubleSlashComments: true,
    globalTimeZoneConfig: true,
    dropTable: {
      cascade: true,
    },
    createSchema: {
      comment: true,
      ifNotExists: true,
      replace: true,
    },
    dropSchema: {
      cascade: true,
      ifExists: true,
    },
    delete: {
      limit: false,
    },
  });

  readonly Query = SnowflakeQuery;
  readonly connectionManager: SnowflakeConnectionManager;
  readonly queryGenerator: SnowflakeQueryGenerator;
  readonly queryInterface: SnowflakeQueryInterface;

  constructor(sequelize: Sequelize, options: SnowflakeDialectOptions) {
    console.warn(
      'The Snowflake dialect is experimental and usage is at your own risk. Its development is exclusively community-driven and not officially supported by the maintainers.',
    );

    super({
      dataTypeOverrides: DataTypes,
      dataTypesDocumentationUrl: 'https://docs.snowflake.com/en/sql-reference/data-types.html',
      identifierDelimiter: '"',
      // TODO: fix the minimum supported version
      minimumDatabaseVersion: '5.7.0',
      name: 'snowflake',
      options,
      sequelize,
    });

    this.connectionManager = new SnowflakeConnectionManager(this);
    this.queryGenerator = new SnowflakeQueryGenerator(this);
    this.queryInterface = new SnowflakeQueryInterface(this);

    this.registerDataTypeParser(['timestamp_ntz'], (value: Date) => {
      const timeZone = this.sequelize.options.timezone;
      const offset = parseUtcOffset(timeZone);
      if (offset !== null) {
        return offset === 0 ? value : new Date(value.getTime() - offset * 60_000);
      }

      return wallClockToDate(value, timeZone);
    });
  }

  parseConnectionUrl(): SnowflakeConnectionOptions {
    throw new Error(
      'The "url" option is not supported in Snowflake. Please use one of the other available connection options.',
    );
  }

  createBindCollector() {
    return createUnspecifiedOrderedBindCollector();
  }

  escapeString(value: string): string {
    // Snowflake treats the backslash as an escape character in single-quoted string constants, so it needs to be escaped
    value = value.replaceAll('\\', '\\\\').replaceAll("'", "''");

    return `'${value}'`;
  }

  canBackslashEscape() {
    return true;
  }

  getDefaultSchema(): string {
    return 'PUBLIC';
  }

  static getSupportedOptions() {
    return DIALECT_OPTION_NAMES;
  }

  static getSupportedConnectionOptions(): readonly string[] {
    return CONNECTION_OPTION_NAMES;
  }
}
