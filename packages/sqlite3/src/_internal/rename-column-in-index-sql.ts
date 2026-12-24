const SQL_TOKEN_REGEX =
  /[xX]?'(?:[^']|'')*'|`(?:[^`]|``)*`|"(?:[^"]|"")*"|\[[^\]]*\]|(?:[\w$\u0080-\uFFFF]+\s*)?\(|[\w$\u0080-\uFFFF]+/g;

function toAsciiLowerCase(value: string): string {
  return value.replaceAll(/[A-Z]/g, character => character.toLowerCase());
}

/**
 * Replaces the name of a column in the column list and the WHERE clause of a CREATE INDEX statement.
 *
 * @param indexSql
 * @param columnName
 * @param newQuotedColumnName
 */
export function renameColumnInIndexSql(
  indexSql: string,
  columnName: string,
  newQuotedColumnName: string,
): string {
  let isAfterTableName = false;

  return indexSql.replaceAll(SQL_TOKEN_REGEX, token => {
    if (token.endsWith('(')) {
      isAfterTableName = true;

      return token;
    }

    const identifier = /^[`"[]/.test(token)
      ? token.slice(1, -1).replaceAll(token[0].repeat(2), token[0])
      : token;

    return isAfterTableName && toAsciiLowerCase(identifier) === toAsciiLowerCase(columnName)
      ? newQuotedColumnName
      : token;
  });
}
