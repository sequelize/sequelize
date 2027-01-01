import type { Sequelize } from '@sequelize/core';
import { AbstractDialect } from '@sequelize/core';
import { createUnspecifiedOrderedBindCollector } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/sql.js';
import { getSynchronizedTypeKeys } from '@sequelize/utils';
import * as DataTypes from './_internal/data-types-overrides.js';
import type { IBMiConnectionOptions, OdbcModule } from './connection-manager.js';
import { IBMiConnectionManager } from './connection-manager.js';
import { IBMiQueryGenerator } from './query-generator.js';
import { IBMiQueryInterface } from './query-interface.js';
import { IBMiQuery } from './query.js';

export interface IbmiDialectOptions {
  /**
   * The odbc library to use.
   * If not provided, the odbc npm library will be used.
   * Must be compatible with the odbc npm library API.
   *
   * Using this option should only be considered as a last resort,
   * as the Sequelize team cannot guarantee its compatibility.
   */
  odbcModule?: OdbcModule;
}

const DIALECT_OPTION_NAMES = getSynchronizedTypeKeys<IbmiDialectOptions>({
  odbcModule: undefined,
});

const CONNECTION_OPTION_NAMES = getSynchronizedTypeKeys<IBMiConnectionOptions>({
  connectionTimeout: undefined,
  loginTimeout: undefined,
  username: undefined,
  system: undefined,
  odbcConnectionString: undefined,
  dataSourceName: undefined,
  password: undefined,
});

const SQL_TYPE_TIMESTAMP = 93;

const TIMESTAMP_REGEX = /^(\d{4}-\d{2}-\d{2})[ .-](\d{2})[:.](\d{2})[:.](\d{2})(\.\d+)?$/;

export class IBMiDialect extends AbstractDialect<IbmiDialectOptions, IBMiConnectionOptions> {
  static readonly supports = AbstractDialect.extendSupport({
    // commits and rolls back through odbc, outside queryRaw, so the core queue would reorder queries around COMMIT
    concurrentQueriesPerConnection: true,
    maxTableAliasLength: 128,
    'VALUES ()': true,
    'ON DUPLICATE KEY': false,
    connectionTransactionMethods: true,
    bulkDefault: true,
    index: {
      using: false,
      where: true,
      functionBased: true,
      collate: false,
      include: false,
    },
    alterColumn: {
      unique: false,
    },
    constraints: {
      onUpdate: false,
    },
    groupedLimit: false,
    upserts: false,
    schemas: true,
    inserts: {
      updateOnDuplicate: '',
      ignoreDuplicates: false,
    },
    dataTypes: {
      COLLATE_BINARY: true,
    },
    removeColumn: {
      cascade: true,
    },
    renameTable: {
      changeSchema: false,
      changeSchemaAndTable: false,
    },
    createSchema: {
      authorization: true,
    },
    dropSchema: {
      cascade: true,
      ifExists: true,
    },
    select: { dummyTable: 'SYSIBM.SYSDUMMY1' },
  });

  readonly connectionManager: IBMiConnectionManager;
  readonly queryGenerator: IBMiQueryGenerator;
  readonly queryInterface: IBMiQueryInterface;
  readonly Query = IBMiQuery;

  constructor(sequelize: Sequelize, options: IbmiDialectOptions) {
    console.warn(
      'The IBMi dialect is experimental and usage is at your own risk. Its development is exclusively community-driven and not officially supported by the maintainers.',
    );

    super({
      dataTypesDocumentationUrl:
        'https://www.ibm.com/support/knowledgecenter/en/ssw_ibm_i_73/db2/rbafzch2data.htm',
      identifierDelimiter: '"',
      minimumDatabaseVersion: '7.3.0',
      name: 'ibmi',
      options,
      sequelize,
      dataTypeOverrides: DataTypes,
    });

    this.connectionManager = new IBMiConnectionManager(this);
    this.queryGenerator = new IBMiQueryGenerator(this);
    this.queryInterface = new IBMiQueryInterface(this);

    this.registerDataTypeParser([SQL_TYPE_TIMESTAMP], (value: string) => {
      const match = TIMESTAMP_REGEX.exec(value);
      if (!match) {
        return value;
      }

      const [, date, hours, minutes, seconds, fraction = ''] = match;

      return `${date} ${hours}:${minutes}:${seconds}${fraction}+00`;
    });
  }

  createBindCollector() {
    return createUnspecifiedOrderedBindCollector();
  }

  escapeBuffer(buffer: Buffer): string {
    return `BLOB(X'${buffer.toString('hex')}')`;
  }

  getDefaultSchema(): string {
    // TODO: what is the default schema in IBMi?
    return '';
  }

  parseConnectionUrl(): IBMiConnectionOptions {
    throw new Error(
      'The "url" option is not supported by the Db2 dialect. Instead, please use the "odbcConnectionString" option.',
    );
  }

  static getSupportedOptions() {
    return DIALECT_OPTION_NAMES;
  }

  static getSupportedConnectionOptions() {
    return CONNECTION_OPTION_NAMES;
  }
}
