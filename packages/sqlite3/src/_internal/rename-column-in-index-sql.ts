const IDENTIFIER = /`(?:[^`]|``)*`|"(?:[^"]|"")*"|\[[^\]]*\]|[\w$\u0080-\uFFFF]+/.source;
const COMMENT = /--[^\n]*(?:\n|$)|\/\*(?:[^*]|\*(?!\/))*\*\//.source;
const SPACE = `(?:\\s|${COMMENT})`;
const STRING = /x?'(?:[^']|'')*'/.source;

const SQL_TOKEN_REGEX = new RegExp(
  [
    `(?<ignored>${COMMENT}|${STRING}|COLLATE${SPACE}+(?:${IDENTIFIER}))`,
    `(?<openingParenthesis>(?:(?:${IDENTIFIER})${SPACE}*)?\\()`,
    IDENTIFIER,
  ].join('|'),
  'gi',
);

const EXPRESSION_KEYWORDS = new Set(
  'and as asc between case collate desc distinct else end escape from glob in is isnull like match not notnull null or regexp then when where'.split(
    ' ',
  ),
);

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

  return indexSql.replaceAll(SQL_TOKEN_REGEX, (token, ignored, openingParenthesis) => {
    if (openingParenthesis) {
      isAfterTableName = true;
    }

    if (
      ignored ||
      openingParenthesis ||
      !isAfterTableName ||
      EXPRESSION_KEYWORDS.has(token.toLowerCase())
    ) {
      return token;
    }

    const identifier = /^[`"[]/.test(token)
      ? token.slice(1, -1).replaceAll(token[0].repeat(2), token[0])
      : token;

    return toAsciiLowerCase(identifier) === toAsciiLowerCase(columnName)
      ? newQuotedColumnName
      : token;
  });
}
