import type {
  FetchDatabaseVersionOptions,
  GeneratedColumnOptions,
  ModelStatic,
  QiDropTableOptions,
  QueryRawOptions,
  RemoveColumnOptions,
  RenameTableOptions,
  SyncGeneratedColumnTriggersOptions,
  TableOrModel,
} from '@sequelize/core';
import {
  AbstractQueryInterface,
  DataTypes,
  QueryTypes,
  TransactionNestMode,
} from '@sequelize/core';
import type { AbstractQueryInterfaceInternal } from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/query-interface-internal.js';
import {
  getGeneratedAttributeDependsOn,
  getGeneratedColumnDependencies,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/generated-columns.js';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import { createHash } from 'node:crypto';
import semver from 'semver';
import type { PostgresDialect } from './dialect.js';
import { PostgresQueryInterfaceInternal } from './query-interface.internal.js';

function md5(text: string): string {
  return createHash('md5').update(text).digest('hex');
}

export class PostgresQueryInterfaceTypescript<
  Dialect extends PostgresDialect = PostgresDialect,
> extends AbstractQueryInterface<Dialect> {
  readonly #internalQueryInterface: AbstractQueryInterfaceInternal;

  constructor(dialect: Dialect, internalQueryInterface?: AbstractQueryInterfaceInternal) {
    internalQueryInterface ??= new PostgresQueryInterfaceInternal(dialect);

    super(dialect, internalQueryInterface);
    this.#internalQueryInterface = internalQueryInterface;
  }

  async fetchDatabaseVersion(options?: FetchDatabaseVersionOptions): Promise<string> {
    const payload = await this.#internalQueryInterface.fetchDatabaseVersionRaw<{
      server_version: string;
    }>(options);

    return payload.server_version;
  }

  async dropTable(tableName: TableOrModel, options?: QiDropTableOptions): Promise<void> {
    // the triggers that maintain its generated columns also live on the tables they read
    const functions = await this.#generatedColumnFunctions(tableName, options);

    // first, as Postgres can refuse to drop the table, which then still needs its triggers
    await super.dropTable(tableName, options);
    await this.#dropFunctions(functions, options);
  }

  async removeColumn(
    tableName: TableOrModel,
    columnName: string,
    options?: RemoveColumnOptions,
  ): Promise<void> {
    // Postgres refuses to drop a column that a trigger names
    const functions = await this.#generatedColumnFunctions(tableName, options, columnName);
    if (functions.length === 0) {
      await super.removeColumn(tableName, columnName, options);

      return;
    }

    await this.sequelize.transaction(
      { nestMode: TransactionNestMode.savepoint, transaction: options?.transaction },
      async transaction => {
        const queryOptions = { ...options, transaction };
        await this.#dropFunctions(functions, queryOptions);
        await super.removeColumn(tableName, columnName, queryOptions);
      },
    );
  }

  async renameTable(
    beforeTableName: TableOrModel,
    afterTableName: TableOrModel,
    options?: RenameTableOptions,
  ): Promise<void> {
    const functions = await this.#generatedColumnFunctions(beforeTableName, options);
    if (functions.length === 0) {
      await super.renameTable(beforeTableName, afterTableName, options);

      return;
    }

    await this.sequelize.transaction(
      { nestMode: TransactionNestMode.savepoint, transaction: options?.transaction },
      async transaction => {
        const queryOptions = { ...options, transaction };
        // the functions name the table, so every write that runs them would fail
        await this.#dropFunctions(functions, queryOptions);
        await super.renameTable(beforeTableName, afterTableName, queryOptions);

        const renamedTable = this.queryGenerator.quoteTable(afterTableName);
        const renamedModel = [...this.sequelize.models].find(
          model => this.queryGenerator.quoteTable(model) === renamedTable,
        );
        if (renamedModel) {
          await this.syncGeneratedColumnTriggers(renamedModel, queryOptions);
        }
      },
    );
  }

  async #dropFunctions(names: string[], options?: QueryRawOptions): Promise<void> {
    for (const name of names) {
      // eslint-disable-next-line no-await-in-loop -- DDL statements run in order
      await this.sequelize.queryRaw(`DROP FUNCTION ${name} CASCADE;`, {
        ...options,
        type: QueryTypes.RAW,
      });
    }
  }

  /**
   * Returns the comment that identifies the functions maintaining the generated columns of a table,
   * so they can be replaced and dropped.
   *
   * @param tableName
   */
  #generatedColumnsOwner(tableName: TableOrModel): string {
    const { queryGenerator } = this;

    return queryGenerator.escape(
      `sequelize generated columns of ${queryGenerator.quoteTable(queryGenerator.extractTableDetails(tableName))}`,
    );
  }

  /**
   * Returns the functions that maintain the generated columns of a table.
   *
   * @param tableName
   * @param options
   * @param triggerColumn only return them if one of their triggers names this column of the table
   */
  async #generatedColumnFunctions(
    tableName: TableOrModel,
    options?: QueryRawOptions,
    triggerColumn?: string,
  ): Promise<string[]> {
    const { queryGenerator } = this;
    const owner = this.#generatedColumnsOwner(tableName);
    const quotedTable = queryGenerator.quoteTable(queryGenerator.extractTableDetails(tableName));
    // the functions live in the schema of the table, which keeps apart the tables of the same name in other schemas
    const functions = await this.sequelize.queryRaw<{ name: string }>(
      `SELECT proc.oid::regprocedure::text AS name FROM pg_description AS description
         INNER JOIN pg_proc AS proc ON proc.oid = description.objoid
         INNER JOIN pg_class AS class ON class.oid = to_regclass(${queryGenerator.escape(quotedTable)}) AND class.relnamespace = proc.pronamespace
        WHERE description.classoid = 'pg_proc'::regclass AND description.description = ${owner}${
          triggerColumn === undefined
            ? ''
            : ` AND EXISTS (
                SELECT FROM pg_depend AS dependency
                  INNER JOIN pg_trigger AS trigger ON dependency.classid = 'pg_trigger'::regclass AND dependency.objid = trigger.oid
                  INNER JOIN pg_attribute AS attribute ON attribute.attrelid = dependency.refobjid AND attribute.attnum = dependency.refobjsubid
                 WHERE dependency.refclassid = 'pg_class'::regclass AND dependency.refobjid = class.oid
                   AND attribute.attname = ${queryGenerator.escape(triggerColumn)} AND obj_description(trigger.tgfoid, 'pg_proc') = ${owner}
              )`
        }`,
      { ...options, plain: false, type: QueryTypes.SELECT },
    );

    return functions.map(({ name }) => name);
  }

  async syncGeneratedColumnTriggers(
    model: ModelStatic,
    options?: SyncGeneratedColumnTriggersOptions,
  ): Promise<void> {
    const { queryGenerator, sequelize } = this;
    const quotedTable = queryGenerator.quoteTable(model.table);
    const owner = this.#generatedColumnsOwner(model);
    const usesDependsOn = [...model.modelDefinition.attributes.values()].some(attribute =>
      getGeneratedAttributeDependsOn(attribute),
    );
    if (!usesDependsOn && (await this.#generatedColumnFunctions(model, options)).length === 0) {
      return;
    }

    await sequelize.transaction(
      { nestMode: TransactionNestMode.savepoint, transaction: options?.transaction },
      async transaction => {
        const queryOptions = { ...options, plain: false, transaction };
        // processes that sync the same table at once, such as app replicas starting together, take turns
        await sequelize.queryRaw(`SELECT pg_advisory_xact_lock(hashtext(${owner}));`, {
          ...queryOptions,
          type: QueryTypes.SELECT,
        });

        const functions = await this.#generatedColumnFunctions(model, queryOptions);
        const statements =
          usesDependsOn && (await this.tableExists(model.table, queryOptions))
            ? await this.#generatedColumnTriggers(
                model,
                quotedTable,
                owner,
                functions,
                queryOptions,
              )
            : [];
        if (!statements) {
          return;
        }

        // dropping the functions drops their triggers too
        await this.#dropFunctions(functions, queryOptions);
        for (const sql of statements) {
          // eslint-disable-next-line no-await-in-loop -- DDL statements run in order
          await sequelize.queryRaw(sql, { ...queryOptions, type: QueryTypes.RAW });
        }
      },
    );
  }

  /**
   * Returns the columns that a query reads from each of the given tables, as Postgres records them for a view of the query.
   * A table is left out when Postgres cannot tell, such as when the query reads its rows whole or through a function.
   *
   * Also returns the other tables that it reads.
   *
   * @param view the name of the view, dropped before returning
   * @param query
   * @param tables quoted table names
   * @param options
   */
  async #readColumns(
    view: string,
    query: string,
    tables: string[],
    options: QueryRawOptions,
  ): Promise<{
    reads: Map<string, { columns: string[]; comparedAsText: string[] | null }>;
    otherTables: string[];
  }> {
    const { queryGenerator, sequelize } = this;
    await sequelize.queryRaw(`CREATE VIEW ${view} AS ${query};`, {
      ...options,
      type: QueryTypes.RAW,
    });
    // a whole-row reference records no column: it shows as attribute 0 in the stored query
    const reads = await sequelize.queryRaw<{
      table: string;
      columns: string[];
      comparedAsText: string[] | null;
    }>(
      `SELECT tables.name AS "table", array_agg(attribute.attname::text ORDER BY attribute.attnum) AS columns,
              array_agg(attribute.attname::text) FILTER (WHERE format_type(attribute.atttypid, attribute.atttypmod) ~ '^(.*[.])?(citext|interval|jsonb|numeric)$' OR NOT EXISTS (
                SELECT FROM pg_operator WHERE oprname = '=' AND oprleft = attribute.atttypid AND oprright = attribute.atttypid
              )) AS "comparedAsText"
         FROM unnest(ARRAY[${[...new Set(tables)].map(table => queryGenerator.escape(table)).join(', ')}]) AS tables(name)
        INNER JOIN pg_depend AS dependency ON dependency.refclassid = 'pg_class'::regclass AND dependency.refobjid = to_regclass(tables.name)
        INNER JOIN pg_rewrite AS rule ON dependency.classid = 'pg_rewrite'::regclass AND dependency.objid = rule.oid
         LEFT JOIN pg_attribute AS attribute ON attribute.attrelid = dependency.refobjid AND attribute.attnum = dependency.refobjsubid AND attribute.attnum > 0
        WHERE rule.ev_class = to_regclass(${queryGenerator.escape(view)}) AND rule.ev_action::text NOT LIKE '%:varattno 0 %'
        GROUP BY tables.name
       HAVING bool_and(attribute.attname IS NOT NULL)`,
      { ...options, type: QueryTypes.SELECT },
    );
    const otherTables = await sequelize.queryRaw<{ name: string }>(
      `SELECT DISTINCT dependency.refobjid::regclass::text AS name FROM pg_depend AS dependency
        INNER JOIN pg_rewrite AS rule ON dependency.classid = 'pg_rewrite'::regclass AND dependency.objid = rule.oid
        WHERE rule.ev_class = to_regclass(${queryGenerator.escape(view)}) AND dependency.refclassid = 'pg_class'::regclass
          AND dependency.refobjid NOT IN (rule.ev_class, ${tables.map(table => `to_regclass(${queryGenerator.escape(table)})`).join(', ')})
        ORDER BY name`,
      { ...options, type: QueryTypes.SELECT },
    );
    await sequelize.queryRaw(`DROP VIEW ${view};`, { ...options, type: QueryTypes.RAW });

    return {
      reads: new Map(reads.map(read => [read.table, read])),
      otherTables: otherTables.map(({ name }) => name),
    };
  }

  /**
   * Returns the statements that create the functions and triggers of a model, and recompute its existing rows,
   * or undefined if `onlyIfChanged` is set and the existing functions come from the same statements.
   *
   * @param model
   * @param quotedTable
   * @param owner
   * @param existingFunctions
   * @param options
   */
  async #generatedColumnTriggers(
    model: ModelStatic,
    quotedTable: string,
    owner: string,
    existingFunctions: string[],
    options: SyncGeneratedColumnTriggersOptions,
  ): Promise<string[] | undefined> {
    const { queryGenerator } = this;
    const { modelDefinition, table } = model;

    // columns are maintained once they exist, so a migration can call this before adding the next one
    const columns = await this.describeTable(table, options);
    const attributes = [...modelDefinition.attributes.values()].filter(
      attribute => getGeneratedAttributeDependsOn(attribute) && columns[attribute.columnName],
    );
    if (attributes.length === 0) {
      return [];
    }

    const primaryKeys = [...modelDefinition.primaryKeysAttributeNames].map(attributeName =>
      modelDefinition.getColumnName(attributeName),
    );
    if (primaryKeys.length === 0) {
      throw new Error(
        `Model ${model.name} must have a primary key to use "dependsOn" in generated attributes.`,
      );
    }

    const dependencies = getGeneratedColumnDependencies(model, attributes);
    // the expression cannot run before all the tables it reads exist, syncing the missing ones calls this again
    const dependencyTablesExist = await Promise.all(
      dependencies.map(async dependency => this.tableExists(dependency.table, options)),
    );
    if (dependencyTablesExist.includes(false)) {
      return [];
    }

    const q = queryGenerator.quoteIdentifier.bind(queryGenerator);
    const alias = q(table.tableName);
    // unique per schema-qualified table, and short enough that the suffixes are not truncated:
    // only ASCII word characters of the name are kept, as identifiers are limited to 63 bytes
    const tableHash = md5(quotedTable).slice(0, 8);
    const prefix = `${table.tableName.replaceAll(/\W/g, '').slice(0, 20)}_${tableHash}_generated`;
    const functionName = (suffix: string) =>
      queryGenerator.quoteTable({ ...table, tableName: `${prefix}${suffix}` });
    const columnNames = attributes.map(attribute => q(attribute.columnName));
    // the names of the computed values, apart from those of the primary key, which can be one of the columns
    const valueNames = columnNames.map((_, i) => q(`sequelize_${i}`));
    // json has no equality operator and citext ignores the case, so their values are compared as text
    const compared = (relation: string, names = columnNames) =>
      attributes
        .map(
          ({ type }, i) =>
            `${relation}.${names[i]}${type instanceof DataTypes.JSON || type instanceof DataTypes.CITEXT ? '::text' : ''}`,
        )
        .join(', ');
    // sql.attribute() resolves to columns of this table, not of the subqueries of the expression
    const expressions = attributes.map(
      attribute =>
        `(${queryGenerator.escape((attribute.generatedAs as GeneratedColumnOptions).expression, { model, mainAlias: table.tableName })})`,
    );

    // only writes the rows whose values change, so the other triggers of the table do not run for nothing
    const refresh = (where: string) =>
      `UPDATE ${quotedTable} SET ${columnNames.map((column, i) => `${column} = refreshed.${valueNames[i]}`).join(', ')}
         FROM (SELECT ${primaryKeys.map(key => `${alias}.${q(key)}`).join(', ')}, ${expressions.map((expression, i) => `${expression} AS ${valueNames[i]}`).join(', ')}
               FROM ${quotedTable}${where}) AS refreshed
        WHERE ${primaryKeys.map(key => `${alias}.${q(key)} = refreshed.${q(key)}`).join(' AND ')}
          AND ROW(${compared(alias)}) IS DISTINCT FROM ROW(${compared('refreshed', valueNames)});`;

    // locking the rows first gives the refresh a snapshot taken after concurrent changes to them commit
    const lockAndRefresh = (where: string) =>
      `PERFORM FROM ${quotedTable}${where} ORDER BY ${primaryKeys.map(key => `${alias}.${q(key)}`).join(', ')} FOR UPDATE; ${refresh(where)}`;

    const { reads, otherTables } = await this.#readColumns(
      functionName('_reads'),
      `SELECT ${expressions.map((expression, i) => `${expression} AS ${columnNames[i]}`).join(', ')} FROM ${quotedTable}`,
      [quotedTable, ...dependencies.map(dependency => queryGenerator.quoteTable(dependency.table))],
      options,
    );
    // the keys are collected into arrays of the type of their column
    const columnTypes = new Map(
      (
        await this.sequelize.queryRaw<{ column: string; type: string }>(
          `SELECT attname::text AS "column", format_type(atttypid, atttypmod) AS type FROM pg_attribute
            WHERE attrelid = to_regclass(${queryGenerator.escape(quotedTable)}) AND attnum > 0`,
          { ...options, type: QueryTypes.SELECT },
        )
      ).map(({ column, type }) => [column, type]),
    );

    // the functions resolve the tables they read as this sync does, whatever the search_path of the writer.
    // Generic plans (Postgres 12+) keep the array of keys from making the queries plan again on every call.
    const settings = `SET search_path FROM CURRENT${semver.gte(this.sequelize.getDatabaseVersion(), '12.0.0') ? ' SET plan_cache_mode = force_generic_plan' : ''}`;
    const createFunction = (name: string, body: string, declarations = '') => [
      `CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql ${settings} AS $sequelize_${tableHash}$ ${declarations}BEGIN ${body} END $sequelize_${tableHash}$;`,
      `COMMENT ON FUNCTION ${name}() IS ${owner};`,
    ];

    // types without an equality operator, such as json, or whose equal values can look different,
    // such as citext, are compared as text
    const readRow = (
      relation: string,
      { comparedAsText }: { comparedAsText: string[] | null },
      readColumns: string[],
    ) =>
      `ROW(${readColumns.map(column => `${relation}.${q(column)}${comparedAsText?.includes(column) ? '::text' : ''}`).join(', ')})`;

    const statements: string[] = [];
    for (const [i, dependency] of dependencies.entries()) {
      const keys = (rows: string) =>
        ` WHERE ${alias}.${q(dependency.key)} IN (${dependency.selectKeys(rows)})`;
      const name = functionName(`_${i}`);
      const dependencyTable = queryGenerator.quoteTable(dependency.table);
      const trigger = (event: string, transitions: string) =>
        `CREATE TRIGGER ${q(`${prefix}_${i}_${event.toLowerCase()}`)} AFTER ${event} ON ${dependencyTable} REFERENCING ${transitions} FOR EACH STATEMENT EXECUTE FUNCTION ${name}();`;
      const keyColumn = dependency.keyColumn && q(dependency.keyColumn);
      // inserted or deleted rows without a key have no row to refresh
      const withKey = keyColumn ? ` WHERE ${keyColumn} IS NOT NULL` : '';

      // An updated row only matters when its key or a column that the expressions read changes. Rows count
      // whole when Postgres cannot tell which columns are read, or when the table has no primary key to pair
      // the old and new rows. Transition tables have no statistics, which makes two other filters traps,
      // measured on a 3.6M-row table:
      // - joining old_rows to new_rows inside the lock or refresh query: the planner overestimates the join
      //   about 100x and scans the whole table, 5x slower than no filter on an 88k-row update;
      // - gating on an EXISTS over that join: a nested loop, still running after 200 s.
      // The keys are collected once into an array instead, which the lock and the refresh look up by index.
      const read = reads.get(dependencyTable);
      const pairKeys = dependency.primaryKeys.map(key => q(key));
      let newRows = 'new_rows';
      let oldRows = 'old_rows';
      let collectKeys = '';
      if (read && pairKeys.length > 0) {
        const readColumns = dependency.keyColumn
          ? [...new Set([...read.columns, dependency.keyColumn])]
          : read.columns;
        const pairs = `new_rows AS n FULL JOIN old_rows AS o ON ${pairKeys.map(key => `o.${key} = n.${key}`).join(' AND ')}`;
        // a row whose primary key changes has no pair
        const changed = `(o.${pairKeys[0]} IS NULL OR n.${pairKeys[0]} IS NULL OR ${readRow('n', read, readColumns)} IS DISTINCT FROM ${readRow('o', read, readColumns)})`;
        newRows = `(SELECT n.* FROM ${pairs} WHERE ${changed})`;
        oldRows = `(SELECT o.* FROM ${pairs} WHERE ${changed})`;
        if (keyColumn) {
          collectKeys = `SELECT array_agg(DISTINCT k.key) INTO sequelize_keys FROM ${pairs}
            CROSS JOIN LATERAL (VALUES (n.${keyColumn}), (o.${keyColumn})) AS k(key) WHERE k.key IS NOT NULL AND ${changed};`;
        }
      }

      collectKeys ||= `SELECT array_agg(k.key) INTO sequelize_keys
        FROM (${dependency.selectKeys(newRows)} UNION ${dependency.selectKeys(oldRows)}) AS k(key) WHERE k.key IS NOT NULL;`;

      statements.push(
        // a refresh that changes no rows still runs the statement triggers of its table: exiting early stops cycles
        ...createFunction(
          name,
          `IF TG_OP = 'INSERT' THEN
             IF EXISTS (SELECT FROM new_rows${withKey}) THEN ${dependency.lockAssociatedRows?.('new_rows') ?? ''} ${lockAndRefresh(keys('new_rows'))} END IF;
           ELSIF TG_OP = 'DELETE' THEN
             IF EXISTS (SELECT FROM old_rows${withKey}) THEN ${lockAndRefresh(keys('old_rows'))} END IF;
           ELSE
             ${collectKeys}
             IF sequelize_keys IS NOT NULL THEN ${dependency.lockAssociatedRows?.(newRows) ?? ''} ${lockAndRefresh(` WHERE ${alias}.${q(dependency.key)} = ANY(sequelize_keys)`)} END IF;
           END IF;
           RETURN NULL;`,
          `DECLARE sequelize_keys ${columnTypes.get(dependency.key)}[]; `,
        ),
        trigger('INSERT', 'NEW TABLE AS new_rows'),
        trigger('UPDATE', 'OLD TABLE AS old_rows NEW TABLE AS new_rows'),
        trigger('DELETE', 'OLD TABLE AS old_rows'),
      );
    }

    // the existing rows, before the trigger below exists, so that each row is computed once.
    // The lock keeps out rows that neither would compute.
    statements.push(`LOCK TABLE ${quotedTable} IN SHARE ROW EXCLUSIVE MODE;`, refresh(''));

    const rowTrigger = (name: string, events: string, condition = '') =>
      `CREATE TRIGGER ${q(`${prefix}${name}`)} BEFORE ${events} ON ${quotedTable} FOR EACH ROW${condition} EXECUTE FUNCTION ${functionName('')}();`;
    // A change to an associated row only refreshes the rows it can see. Locking the associated rows makes one that runs
    // at the same time wait until this row is visible, or this row wait for the change.
    const lockOwnAssociatedRows = dependencies
      .filter(dependency => dependency.ownRowCondition)
      .map(
        dependency =>
          `PERFORM FROM ${queryGenerator.quoteTable(dependency.table)} WHERE ${dependency.ownRowCondition} FOR SHARE; `,
      )
      .join('');
    statements.push(
      ...createFunction(
        functionName(''),
        `${lockOwnAssociatedRows}SELECT ${expressions.join(', ')} INTO ${columnNames.map(column => `NEW.${column}`).join(', ')} FROM (SELECT NEW.*) AS ${alias}; RETURN NEW;`,
      ),
    );

    // The triggers above refresh the rows when other tables change, so an update only matters when it changes a column
    // of the row that the expression reads, or writes the generated columns directly rather than from those triggers.
    // UPDATE OF would miss the columns that an earlier BEFORE trigger changes.
    const ownRead = reads.get(quotedTable);
    statements.push(
      ...(ownRead
        ? [
            rowTrigger('', 'INSERT'),
            rowTrigger(
              '_update',
              'UPDATE',
              ` WHEN (${readRow('NEW', ownRead, ownRead.columns)} IS DISTINCT FROM ${readRow('OLD', ownRead, ownRead.columns)}
                 OR pg_trigger_depth() < 1 AND ROW(${compared('NEW')}) IS DISTINCT FROM ROW(${compared('OLD')}))`,
            ),
          ]
        : [rowTrigger('', 'INSERT OR UPDATE')]),
    );

    const [{ searchPath, triggerCount, definition }] = await this.sequelize.queryRaw<{
      searchPath: string;
      triggerCount: number;
      definition: string | null;
    }>(
      `SELECT current_setting('search_path') AS "searchPath", count(trigger.oid)::integer AS "triggerCount",
              max(obj_description(trigger.oid, 'pg_trigger')) AS definition
         FROM pg_trigger AS trigger WHERE trigger.tgfoid::regprocedure::text = ANY(ARRAY[${existingFunctions.map(name => queryGenerator.escape(name)).join(', ')}]::text[])`,
      { ...options, type: QueryTypes.SELECT },
    );
    const newDefinition = md5([searchPath, ...statements].join('\n'));
    const newTriggerCount = statements.filter(sql => sql.startsWith('CREATE TRIGGER')).length;
    if (options.onlyIfChanged && definition === newDefinition && triggerCount === newTriggerCount) {
      return undefined;
    }

    if (otherTables.length > 0) {
      logger.warn(
        `The generated attributes of ${model.name} that use "dependsOn" read ${otherTables.join(', ')}, which their associations do not cover. Changes to these tables do not refresh them.`,
      );
    }

    return [
      ...statements,
      `COMMENT ON TRIGGER ${q(prefix)} ON ${quotedTable} IS ${queryGenerator.escape(newDefinition)};`,
    ];
  }
}
