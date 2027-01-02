import type {
  CreateDatabaseQueryOptions,
  Expression,
  ListDatabasesQueryOptions,
  ListSchemasQueryOptions,
  ListTablesQueryOptions,
  RemoveIndexQueryOptions,
  RenameTableQueryOptions,
  ShowConstraintsQueryOptions,
  TableOrModel,
  TruncateTableQueryOptions,
} from '@sequelize/core';
import { AbstractQueryGenerator, DataTypes } from '@sequelize/core';
import type {
  ENUM,
  NormalizedDataType,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/data-types.js';
import type { EscapeOptions } from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/query-generator-typescript.js';
import {
  CREATE_DATABASE_QUERY_SUPPORTABLE_OPTIONS,
  normalizeAttributeToSqlColumn,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/query-generator-typescript.js';
import type {
  AttributeToSqlInput,
  AttributeToSqlOptions,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/query-generator.internal-types.js';
import { rejectInvalidOptions } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/check.js';
import { joinSQLFragments } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/join-sql-fragments.js';
import { defaultValueSchemable } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/query-builder-utils.js';
import { generateIndexName } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/string.js';
import semver from 'semver';
import type { PostgresDialect } from './dialect.js';
import { PostgresQueryGeneratorInternal } from './query-generator.internal.js';

const CREATE_DATABASE_QUERY_SUPPORTED_OPTIONS = new Set<keyof CreateDatabaseQueryOptions>([
  'collate',
  'ctype',
  'encoding',
  'template',
]);

/**
 * Temporary class to ease the TypeScript migration
 */
export class PostgresQueryGeneratorTypeScript extends AbstractQueryGenerator {
  readonly #internals: PostgresQueryGeneratorInternal;

  constructor(
    dialect: PostgresDialect,
    internals: PostgresQueryGeneratorInternal = new PostgresQueryGeneratorInternal(dialect),
  ) {
    super(dialect, internals);

    this.#internals = internals;
  }

  listDatabasesQuery(options?: ListDatabasesQueryOptions) {
    let databasesToSkip = this.#internals.getTechnicalDatabaseNames();
    if (options && Array.isArray(options?.skip)) {
      databasesToSkip = [...databasesToSkip, ...options.skip];
    }

    return joinSQLFragments([
      'SELECT datname AS "name" FROM pg_database',
      `WHERE datistemplate = false AND datname NOT IN (${databasesToSkip.map(database => this.escape(database)).join(', ')})`,
    ]);
  }

  createDatabaseQuery(database: string, options?: CreateDatabaseQueryOptions) {
    rejectInvalidOptions(
      'createDatabaseQuery',
      this.dialect,
      CREATE_DATABASE_QUERY_SUPPORTABLE_OPTIONS,
      CREATE_DATABASE_QUERY_SUPPORTED_OPTIONS,
      options,
    );

    return joinSQLFragments([
      `CREATE DATABASE ${this.quoteIdentifier(database)}`,
      options?.encoding ? `ENCODING = ${this.escape(options.encoding)}` : '',
      options?.collate ? `LC_COLLATE = ${this.escape(options.collate)}` : '',
      options?.ctype ? `LC_CTYPE = ${this.escape(options.ctype)}` : '',
      options?.template ? `TEMPLATE = ${this.escape(options.template)}` : '',
    ]);
  }

  listSchemasQuery(options?: ListSchemasQueryOptions) {
    const schemasToSkip = ['public', ...this.#internals.getTechnicalSchemaNames()];

    if (options && Array.isArray(options?.skip)) {
      schemasToSkip.push(...options.skip);
    }

    return joinSQLFragments([
      `SELECT schema_name AS "schema" FROM information_schema.schemata`,
      `WHERE schema_name !~ E'^pg_' AND schema_name NOT IN (${schemasToSkip.map(schema => this.escape(schema)).join(', ')})`,
    ]);
  }

  describeTableQuery(tableName: TableOrModel) {
    const table = this.extractTableDetails(tableName);

    return joinSQLFragments([
      'SELECT',
      'pk.constraint_type as "Constraint",',
      'c.column_name as "Field",',
      'c.column_default as "Default",',
      'c.is_nullable as "Null",',
      'c.is_generated as "Generated",',
      `(CASE WHEN c.udt_name = 'hstore' THEN c.udt_name ELSE c.data_type END) || (CASE WHEN c.character_maximum_length IS NOT NULL THEN '(' || c.character_maximum_length || ')' ELSE '' END) as "Type",`,
      '(SELECT array_agg(e.enumlabel ORDER BY e.enumsortorder) FROM pg_catalog.pg_type t JOIN pg_catalog.pg_enum e ON t.oid=e.enumtypid JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace WHERE t.typname=c.udt_name AND n.nspname=c.udt_schema) AS "special",',
      '(SELECT pgd.description FROM pg_catalog.pg_statio_all_tables AS st INNER JOIN pg_catalog.pg_description pgd on (pgd.objoid=st.relid) WHERE c.ordinal_position=pgd.objsubid AND c.table_name=st.relname AND c.table_schema = st.schemaname) AS "Comment"',
      'FROM information_schema.columns c',
      'LEFT JOIN (SELECT tc.table_schema, tc.table_name,',
      'cu.column_name, tc.constraint_type',
      'FROM information_schema.TABLE_CONSTRAINTS tc',
      'JOIN information_schema.KEY_COLUMN_USAGE  cu',
      'ON tc.table_schema=cu.table_schema and tc.table_name=cu.table_name',
      'and tc.constraint_name=cu.constraint_name',
      `and tc.constraint_type='PRIMARY KEY') pk`,
      'ON pk.table_schema=c.table_schema',
      'AND pk.table_name=c.table_name',
      'AND pk.column_name=c.column_name',
      `WHERE c.table_name = ${this.escape(table.tableName)}`,
      `AND c.table_schema = ${this.escape(table.schema)}`,
    ]);
  }

  listTablesQuery(options?: ListTablesQueryOptions) {
    return joinSQLFragments([
      'SELECT table_name AS "tableName", table_schema AS "schema"',
      `FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_name != 'spatial_ref_sys'`,
      options?.schema
        ? `AND table_schema = ${this.escape(options.schema)}`
        : `AND table_schema !~ E'^pg_' AND table_schema NOT IN (${this.#internals
            .getTechnicalSchemaNames()
            .map(schema => this.escape(schema))
            .join(', ')})`,
      'ORDER BY table_schema, table_name',
    ]);
  }

  renameTableQuery(
    beforeTableName: TableOrModel,
    afterTableName: TableOrModel,
    options?: RenameTableQueryOptions,
  ): string {
    const beforeTable = this.extractTableDetails(beforeTableName);
    const afterTable = this.extractTableDetails(afterTableName);

    if (beforeTable.schema !== afterTable.schema) {
      if (!options?.changeSchema) {
        throw new Error(
          'To move a table between schemas, you must set `options.changeSchema` to true.',
        );
      }

      if (beforeTable.tableName !== afterTable.tableName) {
        throw new Error(
          `Renaming a table and moving it to a different schema is not supported by ${this.dialect.name}.`,
        );
      }

      return `ALTER TABLE ${this.quoteTable(beforeTableName)} SET SCHEMA ${this.quoteIdentifier(afterTable.schema)}`;
    }

    return `ALTER TABLE ${this.quoteTable(beforeTableName)} RENAME TO ${this.quoteIdentifier(afterTable.tableName)}`;
  }

  truncateTableQuery(tableName: TableOrModel, options?: TruncateTableQueryOptions) {
    return joinSQLFragments([
      `TRUNCATE ${this.quoteTable(tableName)}`,
      options?.restartIdentity ? 'RESTART IDENTITY' : '',
      options?.cascade ? 'CASCADE' : '',
    ]);
  }

  showConstraintsQuery(tableName: TableOrModel, options?: ShowConstraintsQueryOptions) {
    const table = this.extractTableDetails(tableName);

    // This reads the system catalogs, because joining the information_schema views is slow on a large schema.
    // It returns the rows those views returned: one per column of a constraint, one per pair of referencing
    // and referenced columns of a foreign key, and NOT NULL constraints listed as CHECK constraints.
    // Postgres converts camelCased alias to lowercase unless quoted
    return joinSQLFragments([
      'SELECT current_database() AS "constraintCatalog",',
      'n.nspname AS "constraintSchema",',
      'c.conname AS "constraintName",',
      'c.constraint_type AS "constraintType",',
      'current_database() AS "tableCatalog",',
      'n.nspname AS "tableSchema",',
      't.relname AS "tableName",',
      'ka.attname AS "columnNames",',
      '(SELECT rn.nspname FROM pg_catalog.pg_class rt JOIN pg_catalog.pg_namespace rn ON rn.oid = rt.relnamespace WHERE rt.oid = c.confrelid) AS "referencedTableSchema",',
      '(SELECT rt.relname FROM pg_catalog.pg_class rt WHERE rt.oid = c.confrelid) AS "referencedTableName",',
      'ra.attname AS "referencedColumnNames",',
      `CASE c.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END AS "deleteAction",`,
      `CASE c.confupdtype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END AS "updateAction",`,
      'c.definition AS "definition",',
      `CASE WHEN c.condeferrable THEN 'YES' ELSE 'NO' END AS "isDeferrable",`,
      `CASE WHEN c.condeferred THEN 'YES' ELSE 'NO' END AS "initiallyDeferred"`,
      'FROM pg_catalog.pg_class t',
      'JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace',
      'JOIN LATERAL (',
      `SELECT conname, CASE contype WHEN 'f' THEN 'FOREIGN KEY' WHEN 'p' THEN 'PRIMARY KEY' WHEN 'u' THEN 'UNIQUE' ELSE 'CHECK' END AS constraint_type,`,
      'conkey, confrelid, confkey, confdeltype, confupdtype, pg_get_expr(conbin, conrelid) AS definition, condeferrable, condeferred',
      `FROM pg_catalog.pg_constraint WHERE conrelid = t.oid AND contype IN ('c', 'f', 'n', 'p', 'u')`,
      // Postgres 18 stores NOT NULL constraints in pg_constraint. Earlier versions do not:
      // their information_schema lists a generated CHECK constraint for each NOT NULL column.
      'UNION ALL',
      `SELECT (n.oid::text || '_' || t.oid::text || '_' || a.attnum::text || '_not_null')::name, 'CHECK',`,
      'NULL, NULL, NULL, NULL, NULL, NULL, false, false',
      'FROM pg_catalog.pg_attribute a WHERE a.attrelid = t.oid AND a.attnum > 0 AND a.attnotnull AND NOT a.attisdropped',
      `AND current_setting('server_version_num')::integer < 180000`,
      ') c ON true',
      `LEFT JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordinal_position) ON c.constraint_type <> 'CHECK'`,
      'LEFT JOIN pg_catalog.pg_attribute ka ON ka.attrelid = t.oid AND ka.attnum = k.attnum',
      'LEFT JOIN pg_catalog.pg_attribute ra ON ra.attrelid = c.confrelid AND ra.attnum = ANY (c.confkey)',
      `WHERE t.relname = ${this.escape(table.tableName)}`,
      `AND n.nspname = ${this.escape(table.schema)}`,
      `AND t.relkind IN ('r', 'p')`,
      options?.columnName ? `AND ka.attname = ${this.escape(options.columnName)}` : '',
      options?.constraintName ? `AND c.conname = ${this.escape(options.constraintName)}` : '',
      options?.constraintType
        ? `AND c.constraint_type = ${this.escape(options.constraintType)}`
        : '',
      // sql_identifier is the type of the information_schema columns. It sorts with the database collation
      // in Postgres 11 and with the C collation in later versions, where it is the same as sorting the names.
      'ORDER BY c.conname::information_schema.sql_identifier, k.ordinal_position, ra.attname::information_schema.sql_identifier',
    ]);
  }

  showIndexesQuery(tableName: TableOrModel) {
    const table = this.extractTableDetails(tableName);

    // TODO [>=6]: refactor the query to use pg_indexes
    return joinSQLFragments([
      'SELECT i.relname AS name, ix.indisprimary AS primary, ix.indisunique AS unique, ix.indkey[:ix.indnkeyatts-1] AS index_fields,',
      'ix.indkey[ix.indnkeyatts:] AS include_fields, array_agg(a.attnum) as column_indexes, array_agg(a.attname) AS column_names,',
      'pg_get_indexdef(ix.indexrelid) AS definition FROM pg_class t, pg_class i, pg_index ix, pg_attribute a , pg_namespace s',
      'WHERE t.oid = ix.indrelid AND i.oid = ix.indexrelid AND a.attrelid = t.oid AND',
      `t.relkind = 'r' and t.relname = ${this.escape(table.tableName)}`,
      `AND s.oid = t.relnamespace AND s.nspname = ${this.escape(table.schema)}`,
      'GROUP BY i.relname, ix.indexrelid, ix.indisprimary, ix.indisunique, ix.indkey, ix.indnkeyatts ORDER BY i.relname;',
    ]);
  }

  removeIndexQuery(
    tableName: TableOrModel,
    indexNameOrAttributes: string | string[],
    options?: RemoveIndexQueryOptions,
  ) {
    if (options?.cascade && options?.concurrently) {
      throw new Error(
        `Cannot specify both concurrently and cascade options in removeIndexQuery for ${this.dialect.name} dialect`,
      );
    }

    let indexName;
    const table = this.extractTableDetails(tableName);
    if (Array.isArray(indexNameOrAttributes)) {
      indexName = generateIndexName(table, { fields: indexNameOrAttributes });
    } else {
      indexName = indexNameOrAttributes;
    }

    return joinSQLFragments([
      'DROP INDEX',
      options?.concurrently ? 'CONCURRENTLY' : '',
      options?.ifExists ? 'IF EXISTS' : '',
      `${this.quoteIdentifier(table.schema)}.${this.quoteIdentifier(indexName)}`,
      options?.cascade ? 'CASCADE' : '',
    ]);
  }

  jsonPathExtractionQuery(
    sqlExpression: string,
    path: ReadonlyArray<number | string>,
    unquote: boolean,
  ): string {
    const operator = path.length === 1 ? (unquote ? '->>' : '->') : unquote ? '#>>' : '#>';

    const pathSql =
      path.length === 1
        ? // when accessing an array index with ->, the index must be a number
          // when accessing an object key with ->, the key must be a string
          this.escape(path[0])
        : // when accessing with #>, the path is always an array of strings
          this.escape(path.map(value => String(value)));

    return sqlExpression + operator + pathSql;
  }

  formatUnquoteJson(arg: Expression, options?: EscapeOptions) {
    return `${this.escape(arg, options)}#>>ARRAY[]::TEXT[]`;
  }

  getUuidV1FunctionCall(): string {
    return 'uuid_generate_v1()';
  }

  getUuidV4FunctionCall(): string {
    const dialectVersion = this.sequelize.getDatabaseVersion();

    if (semver.lt(dialectVersion, '13.0.0')) {
      return 'uuid_generate_v4()';
    }

    // uuid_generate_v4 requires the uuid-ossp extension, which is not installed by default.
    // This has broader support, as it is part of the core Postgres distribution, but is only available since Postgres 13.
    return 'gen_random_uuid()';
  }

  getRandomFloatFunctionCall(): string {
    return 'RANDOM()';
  }

  versionQuery() {
    return 'SHOW SERVER_VERSION';
  }

  attributeToSql(column: AttributeToSqlInput, options?: AttributeToSqlOptions): string {
    const attribute = normalizeAttributeToSqlColumn(column);

    if (
      attribute.type instanceof DataTypes.ABSTRACT &&
      !attribute.type.usageContext &&
      options?.tableOrModel &&
      attribute.field
    ) {
      attribute.type = attribute.type.withUsageContext({
        tableName: this.extractTableDetails(options.tableOrModel),
        columnName: attribute.field,
        sequelize: this.sequelize,
      });
    }

    let type: NormalizedDataType | undefined;
    const arraySubtype =
      attribute.type instanceof DataTypes.ARRAY ? attribute.type.options.type : null;

    if (
      attribute.type instanceof DataTypes.ENUM ||
      (attribute.type instanceof DataTypes.ARRAY && arraySubtype instanceof DataTypes.ENUM)
    ) {
      const enumType = (arraySubtype || attribute.type) as ENUM<string>;
      const values = enumType.options.values;

      if (Array.isArray(values) && values.length > 0) {
        type = `ENUM(${values.map(value => this.escape(value)).join(', ')})`;

        if (attribute.type instanceof DataTypes.ARRAY) {
          type += '[]';
        }
      } else {
        throw new Error("Values for ENUM haven't been defined.");
      }
    }

    if (!type) {
      type = attribute.type;
    }

    let sql = type.toString();

    const generated = this.getGeneratedColumn(attribute);
    if (generated) {
      sql += ` GENERATED ALWAYS AS (${generated.expression}) ${generated.stored ? 'STORED' : 'VIRTUAL'}`;
    }

    if (attribute.allowNull === false) {
      sql += ' NOT NULL';
    }

    if (attribute.autoIncrement) {
      if (attribute.autoIncrementIdentity) {
        sql += ' GENERATED BY DEFAULT AS IDENTITY';
      } else {
        sql += ' SERIAL';
      }
    }

    if (defaultValueSchemable(attribute.defaultValue, this.dialect)) {
      sql += ` DEFAULT ${this.escape(attribute.defaultValue, { type: attribute.type })}`;
    }

    if (attribute.unique === true) {
      this.#internals.assertTypeCanBeUnique(attribute.field, type.toString());
      sql += ' UNIQUE';
    }

    if (attribute.primaryKey) {
      sql += ' PRIMARY KEY';
    }

    if (attribute.references) {
      // an unqualified reference target lives in the same schema as the table that references it
      const schema =
        options?.tableOrModel &&
        (!attribute.references.table || typeof attribute.references.table === 'string')
          ? this.extractTableDetails(options.tableOrModel).schema
          : undefined;

      const referencesTable = this.extractTableDetails(attribute.references.table, {
        schema,
      } as { schema?: string });

      let referencesKey;

      if (!options?.withoutForeignKeyConstraints) {
        if (attribute.references.key) {
          referencesKey = this.quoteIdentifiers(attribute.references.key);
        } else {
          referencesKey = this.quoteIdentifier('id');
        }

        sql += ` REFERENCES ${this.quoteTable(referencesTable)} (${referencesKey})`;

        if (attribute.onDelete) {
          sql += ` ON DELETE ${attribute.onDelete.toUpperCase()}`;
        }

        if (attribute.onUpdate) {
          sql += ` ON UPDATE ${attribute.onUpdate.toUpperCase()}`;
        }

        if (attribute.references.deferrable) {
          sql += ` ${this.#internals.getDeferrableConstraintSnippet(attribute.references.deferrable)}`;
        }
      }
    }

    if (attribute.comment && typeof attribute.comment === 'string') {
      if (options?.context === 'addColumn' || options?.context === 'changeColumn') {
        const quotedAttr = this.quoteIdentifier(attribute.field!);
        const escapedCommentText = this.escape(attribute.comment);
        sql += `; COMMENT ON COLUMN ${this.quoteTable(options.tableOrModel!)}.${quotedAttr} IS ${escapedCommentText}`;
      } else {
        // for createTable event which does it's own parsing
        // TODO: centralize creation of comment statements here
        sql += ` COMMENT ${attribute.comment}`;
      }
    }

    return sql;
  }
}
