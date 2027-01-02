/**
 * Keeps track of the aliases that are shortened in a SELECT query when the `minifyAliases` option is enabled.
 *
 * Subqueries must share the instance of their parent query, as they can refer to each other's aliases.
 */
export class MinifiedAliases {
  readonly #maxTableAliasLength: number;
  readonly #originalColumnAliases = new Map<string, string>();
  readonly #columnAliasesByTable = new Map<string, Map<string, string>>();
  readonly #tableAliases = new Map<string, string>();
  readonly #reservedTableAliases = new Set<string>();

  constructor(maxTableAliasLength: number) {
    this.#maxTableAliasLength = maxTableAliasLength;
  }

  /**
   * The original name of each short column alias, used to restore the names in the results.
   */
  get originalColumnAliases(): ReadonlyMap<string, string> {
    return this.#originalColumnAliases;
  }

  /**
   * Returns the short version of a column alias, and creates it if necessary.
   *
   * @param tableAlias The alias of the table that the column is selected from
   * @param columnAlias The original column alias
   */
  addColumn(tableAlias: string | null | undefined, columnAlias: string): string {
    const existingAlias = this.getColumn(tableAlias, columnAlias);
    if (existingAlias) {
      return existingAlias;
    }

    // the aliases that grouped limits use to order the outer query are short already
    if (/subquery_order_\d/.test(columnAlias)) {
      return columnAlias;
    }

    const minifiedAlias = `_${this.#originalColumnAliases.size}`;
    this.#originalColumnAliases.set(minifiedAlias, columnAlias);

    const tableKey = tableAlias ?? '';
    const columnAliases = this.#columnAliasesByTable.get(tableKey) ?? new Map<string, string>();
    columnAliases.set(columnAlias, minifiedAlias);
    this.#columnAliasesByTable.set(tableKey, columnAliases);

    return minifiedAlias;
  }

  /**
   * Returns the short version of a column alias, if there is one.
   *
   * @param tableAlias The alias of the table that the column is selected from
   * @param columnAlias The original column alias
   */
  getColumn(tableAlias: string | null | undefined, columnAlias: string): string | undefined {
    return this.#columnAliasesByTable.get(tableAlias ?? '')?.get(columnAlias);
  }

  /**
   * Like {@link getColumn}, but also finds aliases that include the path of the association,
   * no matter whether that path is separated by `.` or `->`.
   *
   * @param tableAlias The alias of the table that the column is selected from
   * @param column The name of the column, with or without the path of the association
   */
  findColumn(tableAlias: string | null | undefined, column: unknown): string | undefined {
    if (typeof column !== 'string') {
      return undefined;
    }

    const names = [column, column.replaceAll('->', '.'), column.replaceAll('.', '->')];
    const paths = tableAlias ? [tableAlias, tableAlias.replaceAll('->', '.')] : [];
    const columnPath = paths.find(path => column.startsWith(`${path}.`));
    if (columnPath) {
      names.push(column.slice(columnPath.length + 1));
    }

    for (const candidate of [
      ...names,
      ...paths.flatMap(path => names.map(name => `${path}.${name}`)),
    ]) {
      const minifiedAlias = this.getColumn(tableAlias, candidate);
      if (minifiedAlias) {
        return minifiedAlias;
      }
    }

    return undefined;
  }

  /**
   * Prevents a table alias of the user from being used as a short alias.
   *
   * @param tableAlias
   */
  reserveTable(tableAlias: string): void {
    this.#reservedTableAliases.add(tableAlias);
  }

  /**
   * Returns the alias to use for a table, and creates a short one if the original is too long.
   *
   * @param tableAlias The original table alias
   */
  addTable(tableAlias: string): string {
    const existingAlias = this.getTable(tableAlias);

    if (
      existingAlias !== tableAlias ||
      Buffer.byteLength(tableAlias, 'utf8') <= this.#maxTableAliasLength
    ) {
      return existingAlias;
    }

    let index = this.#tableAliases.size;
    let minifiedAlias;

    do {
      minifiedAlias = `%${index++}`;
    } while (this.#reservedTableAliases.has(minifiedAlias));

    this.#tableAliases.set(tableAlias, minifiedAlias);
    this.reserveTable(minifiedAlias);

    return minifiedAlias;
  }

  /**
   * Returns the short version of a table alias, or the original one if it was not shortened.
   *
   * @param tableAlias The original table alias
   */
  getTable(tableAlias: string): string {
    return (
      this.#tableAliases.get(tableAlias) ??
      this.#tableAliases.get(tableAlias.replaceAll('.', '->')) ??
      tableAlias
    );
  }
}
