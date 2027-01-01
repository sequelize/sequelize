import type { AbstractDialect } from '@sequelize/core';
import { sql as sqlTag } from '@sequelize/core';
import {
  findForeignKeyReference,
  hasForeignKeyReference,
  injectReplacements,
  mapBindParameters,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/sql.js';
import { expect } from 'chai';
import {
  createSequelizeInstance,
  expectPerDialect,
  expectsql,
  getTestDialect,
  sequelize,
  toHaveProperties,
  toMatchSql,
} from '../../support.js';

const { list } = sqlTag;

const dialect = sequelize.dialect;

const supportsNamedParameters = ['sqlite3', 'mssql'].includes(getTestDialect());
const endsCommentAtCarriageReturn = ['postgres', 'mssql'].includes(dialect.name);

describe('mapBindParameters', () => {
  it('parses named bind parameters', () => {
    const { sql, bindOrder } = mapBindParameters(
      `SELECT ${dialect.TICK_CHAR_LEFT}$id${dialect.TICK_CHAR_RIGHT} FROM users WHERE id = '$id' OR id = $id OR id = '''$id'''`,
      dialect,
    );

    expectsql(sql, {
      default: `SELECT [$id] FROM users WHERE id = '$id' OR id = ? OR id = '''$id'''`,
      postgres: `SELECT "$id" FROM users WHERE id = '$id' OR id = $1 OR id = '''$id'''`,
      sqlite3: `SELECT \`$id\` FROM users WHERE id = '$id' OR id = $id OR id = '''$id'''`,
      mssql: `SELECT [$id] FROM users WHERE id = '$id' OR id = @id OR id = '''$id'''`,
      oracle: `SELECT "$id" FROM users WHERE id = '$id' OR id = :1 OR id = '''$id'''`,
    });

    if (supportsNamedParameters) {
      expect(bindOrder).to.be.null;
    } else {
      expect(bindOrder).to.deep.eq(['id']);
    }
  });

  it('parses numeric bind parameters', () => {
    const { sql, bindOrder, parameterSet } = mapBindParameters(
      `SELECT * FROM users WHERE id = $1`,
      dialect,
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = ?`,
      postgres: `SELECT * FROM users WHERE id = $1`,
      sqlite3: `SELECT * FROM users WHERE id = $1`,
      mssql: `SELECT * FROM users WHERE id = @1`,
      oracle: `SELECT * FROM users WHERE id = :1`,
    });

    if (supportsNamedParameters) {
      expect(bindOrder).to.be.null;
    } else {
      expect(bindOrder).to.deep.eq(['1']);
    }

    expect(parameterSet).to.deep.eq(new Set(['1']));
  });

  it('parses bind parameters followed by cast syntax', () => {
    const { sql } = mapBindParameters(`SELECT * FROM users WHERE id = $param::string`, dialect);

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = ?::string`,
      postgres: `SELECT * FROM users WHERE id = $1::string`,
      sqlite3: `SELECT * FROM users WHERE id = $param::string`,
      mssql: `SELECT * FROM users WHERE id = @param::string`,
      oracle: `SELECT * FROM users WHERE id = :1::string`,
    });
  });

  it('parses bind parameters following JSON extraction', () => {
    const { sql } = mapBindParameters(`SELECT * FROM users WHERE json_col->>$key`, dialect);

    expectsql(sql, {
      default: `SELECT * FROM users WHERE json_col->>?`,
      postgres: `SELECT * FROM users WHERE json_col->>$1`,
      sqlite3: `SELECT * FROM users WHERE json_col->>$key`,
      mssql: `SELECT * FROM users WHERE json_col->>@key`,
      oracle: `SELECT * FROM users WHERE json_col->>:1`,
    });
  });

  it('parses bind parameters followed by a semicolon', () => {
    const { sql } = mapBindParameters('SELECT * FROM users WHERE id = $id;', dialect);

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = ?;`,
      postgres: `SELECT * FROM users WHERE id = $1;`,
      sqlite3: `SELECT * FROM users WHERE id = $id;`,
      mssql: `SELECT * FROM users WHERE id = @id;`,
      ibmi: `SELECT * FROM users WHERE id = ?;`, // 'default' removes the ; for ibmi
      oracle: `SELECT * FROM users WHERE id = :1;`,
    });
  });

  if (sequelize.dialect.supports.dataTypes.ARRAY) {
    it('parses bind parameters inside ARRAY[]', () => {
      const { sql } = mapBindParameters(
        'SELECT * FROM users WHERE id = ARRAY[$id1]::int[];',
        dialect,
      );

      expectsql(sql, {
        default: 'SELECT * FROM users WHERE id = ARRAY[$1]::int[];',
      });
    });
  }

  it('parses single letter bind parameters', () => {
    const { sql, bindOrder, parameterSet } = mapBindParameters(
      `SELECT * FROM users WHERE id = $a`,
      dialect,
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = ?`,
      postgres: `SELECT * FROM users WHERE id = $1`,
      sqlite3: `SELECT * FROM users WHERE id = $a`,
      mssql: `SELECT * FROM users WHERE id = @a`,
      oracle: `SELECT * FROM users WHERE id = :1`,
    });

    if (supportsNamedParameters) {
      expect(bindOrder).to.be.null;
    } else {
      expect(bindOrder).to.deep.eq(['a']);
    }

    expect(parameterSet).to.deep.eq(new Set(['a']));
  });

  it(`does not consider the token to be a bind parameter if it does not follow '(', ',', '=' or whitespace`, () => {
    const { sql, bindOrder } = mapBindParameters(
      `SELECT * FROM users WHERE id = fn($id) OR id = fn('a',$id) OR id=$id OR id$id = 1 OR id = $id`,
      dialect,
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = fn(?) OR id = fn('a',?) OR id=? OR id$id = 1 OR id = ?`,
      postgres: `SELECT * FROM users WHERE id = fn($1) OR id = fn('a',$1) OR id=$1 OR id$id = 1 OR id = $1`,
      sqlite3: `SELECT * FROM users WHERE id = fn($id) OR id = fn('a',$id) OR id=$id OR id$id = 1 OR id = $id`,
      mssql: `SELECT * FROM users WHERE id = fn(@id) OR id = fn('a',@id) OR id=@id OR id$id = 1 OR id = @id`,
      oracle: `SELECT * FROM users WHERE id = fn(:1) OR id = fn('a',:1) OR id=:1 OR id$id = 1 OR id = :1`,
    });

    if (supportsNamedParameters) {
      expect(bindOrder).to.be.null;
    } else if (dialect.name === 'postgres' || dialect.name === 'oracle') {
      expect(bindOrder).to.deep.eq(['id']);
    } else {
      expect(bindOrder).to.deep.eq(['id', 'id', 'id', 'id']);
    }
  });

  it('does not consider the token to be a bind parameter if it is part of a $ quoted string', () => {
    const { sql, bindOrder } = mapBindParameters(
      `SELECT * FROM users WHERE id = $tag$ $id $tag$ OR id = $$ $id $$`,
      dialect,
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = $tag$ $id $tag$ OR id = $$ $id $$`,
    });

    if (supportsNamedParameters) {
      expect(bindOrder).to.be.null;
    } else {
      expect(bindOrder).to.deep.eq([]);
    }
  });

  it('does not consider the token to be a bind parameter if it is part of a nested $ quoted string', () => {
    const { sql, bindOrder } = mapBindParameters(
      `SELECT * FROM users WHERE id = $tag1$ $tag2$ $id $tag2$ $tag1$`,
      dialect,
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = $tag1$ $tag2$ $id $tag2$ $tag1$`,
    });

    if (supportsNamedParameters) {
      expect(bindOrder).to.be.null;
    } else {
      expect(bindOrder).to.deep.eq([]);
    }
  });

  it('does consider the token to be a bind parameter if it is in between two identifiers that look like $ quoted strings', () => {
    const { sql, bindOrder } = mapBindParameters(`SELECT z$$ $id x$$ * FROM users`, dialect);

    expectsql(sql, {
      default: `SELECT z$$ ? x$$ * FROM users`,
      postgres: `SELECT z$$ $1 x$$ * FROM users`,
      sqlite3: `SELECT z$$ $id x$$ * FROM users`,
      mssql: `SELECT z$$ @id x$$ * FROM users`,
      oracle: `SELECT z$$ :1 x$$ * FROM users`,
    });

    if (supportsNamedParameters) {
      expect(bindOrder).to.be.null;
    } else {
      expect(bindOrder).to.deep.eq(['id']);
    }
  });

  it('does consider the token to be a bind parameter if it is located after a $ quoted string', () => {
    const { sql, bindOrder } = mapBindParameters(
      `SELECT $$ abc $$ AS string FROM users WHERE id = $id`,
      dialect,
    );

    expectsql(sql, {
      default: `SELECT $$ abc $$ AS string FROM users WHERE id = ?`,
      postgres: `SELECT $$ abc $$ AS string FROM users WHERE id = $1`,
      sqlite3: `SELECT $$ abc $$ AS string FROM users WHERE id = $id`,
      mssql: `SELECT $$ abc $$ AS string FROM users WHERE id = @id`,
      oracle: `SELECT $$ abc $$ AS string FROM users WHERE id = :1`,
    });

    if (supportsNamedParameters) {
      expect(bindOrder).to.be.null;
    } else {
      expect(bindOrder).to.deep.eq(['id']);
    }
  });

  it('does not consider the token to be a bind parameter if it is part of a string with a backslash escaped quote, in dialects that support backslash escape', () => {
    expectPerDialect(
      () => mapBindParameters(`SELECT * FROM users WHERE id = '\\' $id' OR id = $id`, dialect),
      {
        default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = '\\' $id' OR id = $id`),

        'mysql mariadb snowflake': toHaveProperties({
          sql: toMatchSql(`SELECT * FROM users WHERE id = '\\' $id' OR id = ?`),
          bindOrder: ['id'],
        }),
      },
    );
  });

  it('does not consider the token to be a bind parameter if it is part of a string with a backslash escaped quote, in dialects that support standardConformingStrings = false', () => {
    if (!supportsNonStandardConformingStrings()) {
      return;
    }

    expectPerDialect(
      () =>
        mapBindParameters(
          `SELECT * FROM users WHERE id = '\\' $id' OR id = $id`,
          getNonStandardConfirmingStringDialect(),
        ),
      {
        default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = '\\' $id' OR id = $id`),

        'mysql mariadb snowflake': toHaveProperties({
          sql: toMatchSql(`SELECT * FROM users WHERE id = '\\' $id' OR id = ?`),
          bindOrder: ['id'],
        }),
        postgres: toHaveProperties({
          sql: `SELECT * FROM users WHERE id = '\\' $id' OR id = $1`,
          bindOrder: ['id'],
        }),
      },
    );
  });

  it('does not consider the token to be a bind parameter if it is part of an E-prefixed string with a backslash escaped quote, in dialects that support E-prefixed strings', () => {
    expectPerDialect(
      () => mapBindParameters(`SELECT * FROM users WHERE id = E'\\' $id' OR id = $id`, dialect),
      {
        default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = E'\\' $id' OR id = $id`),

        'mysql mariadb snowflake': toHaveProperties({
          sql: toMatchSql(`SELECT * FROM users WHERE id = E'\\' $id' OR id = ?`),
          bindOrder: ['id'],
        }),
        postgres: toHaveProperties({
          sql: `SELECT * FROM users WHERE id = E'\\' $id' OR id = $1`,
          bindOrder: ['id'],
        }),
      },
    );
  });

  it('treats strings prefixed with a lowercase e as E-prefixed strings too', () => {
    expectPerDialect(
      () => mapBindParameters(`SELECT * FROM users WHERE id = e'\\' $id' OR id = $id`, dialect),
      {
        default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = e'\\' $id' OR id = $id`),

        'mysql mariadb snowflake': toHaveProperties({
          sql: toMatchSql(`SELECT * FROM users WHERE id = e'\\' $id' OR id = ?`),
          bindOrder: ['id'],
        }),
        postgres: toHaveProperties({
          sql: `SELECT * FROM users WHERE id = e'\\' $id' OR id = $1`,
          bindOrder: ['id'],
        }),
      },
    );
  });

  it('considers the token to be a bind parameter if it is outside a string ending with an escaped backslash', () => {
    const { sql, bindOrder } = mapBindParameters(
      `SELECT * FROM users WHERE id = '\\\\' OR id = $id`,
      dialect,
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = '\\\\' OR id = ?`,
      postgres: `SELECT * FROM users WHERE id = '\\\\' OR id = $1`,
      sqlite3: `SELECT * FROM users WHERE id = '\\\\' OR id = $id`,
      mssql: `SELECT * FROM users WHERE id = '\\\\' OR id = @id`,
      oracle: `SELECT * FROM users WHERE id = '\\\\' OR id = :1`,
    });

    if (supportsNamedParameters) {
      expect(bindOrder).to.be.null;
    } else {
      expect(bindOrder).to.deep.eq(['id']);
    }
  });

  it('does not consider the token to be a bind parameter if it is part of a string with an escaped backslash followed by a backslash escaped quote', () => {
    expectPerDialect(
      () => mapBindParameters(`SELECT * FROM users WHERE id = '\\\\\\' $id' OR id = $id`, dialect),
      {
        default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = '\\\\\\' $id' OR id = $id`),

        'mysql mariadb snowflake': toHaveProperties({
          sql: toMatchSql(`SELECT * FROM users WHERE id = '\\\\\\' $id' OR id = ?`),
          bindOrder: ['id'],
        }),
      },
    );
  });

  it('does not consider the token to be a bind parameter if it is in a single line comment', () => {
    const { sql } = mapBindParameters(
      `
      SELECT * FROM users -- WHERE id = $id
      WHERE id = $id
    `,
      dialect,
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users -- WHERE id = $id
        WHERE id = ?
      `,
      postgres: `
        SELECT * FROM users -- WHERE id = $id
        WHERE id = $1
      `,
      sqlite3: `
        SELECT * FROM users -- WHERE id = $id
        WHERE id = $id
      `,
      mssql: `
        SELECT * FROM users -- WHERE id = $id
        WHERE id = @id
      `,
      oracle: `
        SELECT * FROM users -- WHERE id = $id
        WHERE id = :1
      `,
    });
  });

  it('does not consider the token to be a bind parameter if it is in a double-quoted string or identifier', () => {
    const { sql } = mapBindParameters(`SELECT "it's $id" FROM users WHERE id = $id`, dialect);

    expectsql(sql, {
      default: `SELECT "it's $id" FROM users WHERE id = ?`,
      postgres: `SELECT "it's $id" FROM users WHERE id = $1`,
      sqlite3: `SELECT "it's $id" FROM users WHERE id = $id`,
      mssql: `SELECT "it's $id" FROM users WHERE id = @id`,
      oracle: `SELECT "it's $id" FROM users WHERE id = :1`,
    });
  });

  if (dialect.name === 'mysql' || dialect.name === 'mariadb') {
    it('considers \\ to escape the next character in double-quoted strings', () => {
      const { sql } = mapBindParameters(
        `SELECT "a \\" $id" FROM users WHERE id = $id AND name = "\\\\" AND age = $id`,
        dialect,
      );

      expect(sql).to.equal(
        `SELECT "a \\" $id" FROM users WHERE id = ? AND name = "\\\\" AND age = ?`,
      );
    });
  }

  if (dialect.name !== 'mysql' && dialect.name !== 'mariadb') {
    it('considers -- to start a single line comment even if it is not followed by a space', () => {
      const { sql } = mapBindParameters(
        `
      SELECT * FROM users --"$id'
      WHERE id = $id
    `,
        dialect,
      );

      expectsql(sql, {
        default: `
        SELECT * FROM users --"$id'
        WHERE id = ?
      `,
        postgres: `
        SELECT * FROM users --"$id'
        WHERE id = $1
      `,
        sqlite3: `
        SELECT * FROM users --"$id'
        WHERE id = $id
      `,
        mssql: `
        SELECT * FROM users --"$id'
        WHERE id = @id
      `,
        oracle: `
        SELECT * FROM users --"$id'
        WHERE id = :1
      `,
      });
    });
  }

  if (!endsCommentAtCarriageReturn) {
    it('does not end a -- comment at a carriage return', () => {
      const sql = `SELECT 1 -- \r, $id`;

      expect(mapBindParameters(sql, dialect).sql).to.equal(sql);
    });
  }

  if (getTestDialect() === 'sqlite3') {
    for (const identifier of ['[a"b]', '[a--b]', '[a $id b]']) {
      it(`does not parse the content of the bracket-quoted identifier ${identifier}`, () => {
        const sql = `SELECT ${identifier}, $id`;

        expect(mapBindParameters(sql, dialect).sql).to.equal(
          `SELECT ${identifier}${mapBindParameters(', $id', dialect).sql}`,
        );
      });
    }
  }

  if (dialect.name === 'mssql') {
    for (const identifier of ['[a]]"b]', '[a]] $id b]']) {
      it(`considers ]] to be an escaped bracket in the identifier ${identifier}`, () => {
        const sql = `SELECT ${identifier}, $id`;

        expect(mapBindParameters(sql, dialect).sql).to.equal(
          `SELECT ${identifier}${mapBindParameters(', $id', dialect).sql}`,
        );
      });
    }
  }

  describe('single line comments containing a double quote', () => {
    const isMySqlLike = dialect.name === 'mysql' || dialect.name === 'mariadb';
    const cases: Array<[title: string, comment: string, isSupported: boolean]> = [
      ['ends a -- comment at a carriage return', `--"\r`, endsCommentAtCarriageReturn],
      ['considers -- followed by a tab to start a comment', `--\t"\n`, true],
      ['considers # to start a comment', `#"\n`, isMySqlLike],
    ];

    for (const [title, comment, isSupported] of cases) {
      if (!isSupported) {
        continue;
      }

      it(title, () => {
        const sql = `SELECT 1 ${comment}, $id`;

        expect(mapBindParameters(sql, dialect).sql).to.equal(
          `SELECT 1 ${comment}${mapBindParameters(`, $id`, dialect).sql}`,
        );
      });
    }
  });

  it('does not consider the token to be a bind parameter if it is in string but a previous comment included a string delimiter', () => {
    const { sql } = mapBindParameters(
      `
      SELECT * FROM users -- '
      WHERE id = ' $id '
    `,
      dialect,
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users -- '
        WHERE id = ' $id '
      `,
    });
  });

  it('does not consider the token to be a bind parameter if it is in a single line comment', () => {
    const { sql } = mapBindParameters(
      `
      SELECT * FROM users /*
      WHERE id = $id
      */
      WHERE id = $id
    `,
      dialect,
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users /*
        WHERE id = $id
        */
        WHERE id = ?
      `,
      postgres: `
        SELECT * FROM users /*
        WHERE id = $id
        */
        WHERE id = $1
      `,
      sqlite3: `
        SELECT * FROM users /*
        WHERE id = $id
        */
        WHERE id = $id
      `,
      mssql: `
        SELECT * FROM users /*
        WHERE id = $id
        */
        WHERE id = @id
      `,
      oracle: `
        SELECT * FROM users /*
        WHERE id = $id
        */
        WHERE id = :1
      `,
    });
  });
});

describe('injectReplacements (named replacements)', () => {
  it('parses named replacements', () => {
    const sql = injectReplacements(
      `SELECT ${dialect.TICK_CHAR_LEFT}:id${dialect.TICK_CHAR_RIGHT} FROM users WHERE id = ':id' OR id = :id OR id = ''':id'''`,
      dialect,
      {
        id: 1,
      },
    );

    expectsql(sql, {
      default: `SELECT [:id] FROM users WHERE id = ':id' OR id = 1 OR id = ''':id'''`,
    });
  });

  // Replacement *values* must always be escaped as plain string literals, never re-interpreted as
  // SQL. These guards cover values shaped like placeholders and like SQL function calls.
  it('escapes replacement values that look like a named replacement', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE id = :id`, dialect, {
      id: ':id',
    });

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = ':id'`,
      mssql: `SELECT * FROM users WHERE id = N':id'`,
    });
  });

  it('escapes replacement values that look like a positional bind parameter', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE id = :id`, dialect, {
      id: '$1',
    });

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = '$1'`,
      mssql: `SELECT * FROM users WHERE id = N'$1'`,
    });
  });

  it('escapes replacement values that look like a positional replacement', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE id = :id`, dialect, {
      id: '?',
    });

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = '?'`,
      mssql: `SELECT * FROM users WHERE id = N'?'`,
    });
  });

  it('escapes replacement values that look like a SQL date expression', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE createdAt = :date`, dialect, {
      date: `TO_DATE('2024/01/01','YYYY/MM/DD')`,
    });

    expectsql(sql, {
      default: `SELECT * FROM users WHERE createdAt = 'TO_DATE(''2024/01/01'',''YYYY/MM/DD'')'`,
      'mariadb mysql': `SELECT * FROM users WHERE createdAt = 'TO_DATE(\\'2024/01/01\\',\\'YYYY/MM/DD\\')'`,
      mssql: `SELECT * FROM users WHERE createdAt = N'TO_DATE(''2024/01/01'',''YYYY/MM/DD'')'`,
    });
  });

  it('throws if a named replacement is not provided as an own property', () => {
    expect(() => {
      injectReplacements(`SELECT * FROM users WHERE id = :toString`, dialect, {
        id: 1,
      });
    }).to.throw('Named replacement ":toString" has no entry in the replacement map.');
  });

  it('parses named replacements followed by cast syntax', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE id = :id::string`, dialect, {
      id: 1,
    });

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = 1::string`,
    });
  });

  it('parses named replacements following JSON extraction', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE json_col->>:key`, dialect, {
      key: 'name',
    });

    expectsql(sql, {
      default: `SELECT * FROM users WHERE json_col->>'name'`,
      mssql: `SELECT * FROM users WHERE json_col->>N'name'`,
    });
  });

  it('parses named replacements followed by a semicolon', () => {
    const sql = injectReplacements('SELECT * FROM users WHERE id = :id;', dialect, {
      id: 1,
    });

    expectsql(sql, {
      default: 'SELECT * FROM users WHERE id = 1;',
      ibmi: `SELECT * FROM users WHERE id = 1;`, // 'default' removes the ; for ibmi
    });
  });

  // this is an officially supported workaround.
  // The right way to support ARRAY in replacement is https://github.com/sequelize/sequelize/issues/14410
  if (sequelize.dialect.supports.dataTypes.ARRAY) {
    it('parses named replacements inside ARRAY[]', () => {
      const sql = injectReplacements(
        'SELECT * FROM users WHERE id = ARRAY[:id1]::int[] OR id = ARRAY[:id1,:id2]::int[] OR id = ARRAY[:id1, :id2]::int[];',
        dialect,
        {
          id1: 1,
          id2: 4,
        },
      );

      expectsql(sql, {
        default:
          'SELECT * FROM users WHERE id = ARRAY[1]::int[] OR id = ARRAY[1,4]::int[] OR id = ARRAY[1, 4]::int[];',
      });
    });
  }

  it('parses single letter named replacements', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE id = :a`, dialect, {
      a: 1,
    });

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = 1`,
    });
  });

  it(`does not consider the token to be a replacement if it does not follow '(', ',', '=' or whitespace`, () => {
    const sql = injectReplacements(
      `SELECT * FROM users WHERE id = fn(:id) OR id = fn('a',:id) OR id=:id OR id = :id`,
      dialect,
      {
        id: 1,
      },
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = fn(1) OR id = fn('a',1) OR id=1 OR id = 1`,
    });
  });

  it('does not consider the token to be a replacement if it is part of a $ quoted string', () => {
    const sql = injectReplacements(
      `SELECT * FROM users WHERE id = $tag$ :id $tag$ OR id = $$ :id $$`,
      dialect,
      {
        id: 1,
      },
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = $tag$ :id $tag$ OR id = $$ :id $$`,
    });
  });

  it('does not consider the token to be a replacement if it is part of a nested $ quoted string', () => {
    const sql = injectReplacements(
      `SELECT * FROM users WHERE id = $tag1$ $tag2$ :id $tag2$ $tag1$`,
      dialect,
      {
        id: 1,
      },
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = $tag1$ $tag2$ :id $tag2$ $tag1$`,
    });
  });

  it('does consider the token to be a replacement if it is in between two identifiers that look like $ quoted strings', () => {
    const sql = injectReplacements(`SELECT z$$ :id x$$ * FROM users`, dialect, {
      id: 1,
    });

    expectsql(sql, {
      default: `SELECT z$$ 1 x$$ * FROM users`,
    });
  });

  it('does consider the token to be a bind parameter if it is located after a $ quoted string', () => {
    const sql = injectReplacements(
      `SELECT $$ abc $$ AS string FROM users WHERE id = :id`,
      dialect,
      {
        id: 1,
      },
    );

    expectsql(sql, {
      default: `SELECT $$ abc $$ AS string FROM users WHERE id = 1`,
    });
  });

  it('does not consider the token to be a replacement if it is part of a string with a backslash escaped quote', () => {
    const test = () =>
      injectReplacements(`SELECT * FROM users WHERE id = '\\' :id' OR id = :id`, dialect, {
        id: 1,
      });

    expectPerDialect(test, {
      default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = '\\' :id' OR id = :id`),

      'mysql mariadb snowflake': toMatchSql(`SELECT * FROM users WHERE id = '\\' :id' OR id = 1`),
    });
  });

  it('does not consider the token to be a replacement if it is part of a string with a backslash escaped quote, in dialects that support standardConformingStrings = false', () => {
    if (!supportsNonStandardConformingStrings()) {
      return;
    }

    const test = () =>
      injectReplacements(
        `SELECT * FROM users WHERE id = '\\' :id' OR id = :id`,
        getNonStandardConfirmingStringDialect(),
        { id: 1 },
      );

    expectPerDialect(test, {
      default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = '\\' :id' OR id = :id`),

      'mysql mariadb postgres snowflake': toMatchSql(
        `SELECT * FROM users WHERE id = '\\' :id' OR id = 1`,
      ),
    });
  });

  it('does not consider the token to be a replacement if it is part of an E-prefixed string with a backslash escaped quote, in dialects that support E-prefixed strings', () => {
    expectPerDialect(
      () =>
        injectReplacements(`SELECT * FROM users WHERE id = E'\\' :id' OR id = :id`, dialect, {
          id: 1,
        }),
      {
        default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = E'\\' :id' OR id = :id`),

        'mysql mariadb postgres snowflake': toMatchSql(
          `SELECT * FROM users WHERE id = E'\\' :id' OR id = 1`,
        ),
      },
    );
  });

  it('considers the token to be a replacement if it is outside a string ending with an escaped backslash', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE id = '\\\\' OR id = :id`, dialect, {
      id: 1,
    });

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = '\\\\' OR id = 1`,
    });
  });

  it('does not consider the token to be a replacement if it is part of a string with an escaped backslash followed by a backslash escaped quote', () => {
    const test = () =>
      injectReplacements(`SELECT * FROM users WHERE id = '\\\\\\' :id' OR id = :id`, dialect, {
        id: 1,
      });

    expectPerDialect(test, {
      default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = '\\\\\\' :id' OR id = :id`),

      'mysql mariadb snowflake': `SELECT * FROM users WHERE id = '\\\\\\' :id' OR id = 1`,
    });
  });

  it('does not consider the token to be a replacement if it is in a single line comment', () => {
    const sql = injectReplacements(
      `
      SELECT * FROM users -- WHERE id = :id
      WHERE id = :id
    `,
      dialect,
      { id: 1 },
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users -- WHERE id = :id
        WHERE id = 1
      `,
    });
  });

  it('does not consider the token to be a replacement if it is in a double-quoted string or identifier', () => {
    const sql = injectReplacements(`SELECT "it's :id" FROM users WHERE id = :id`, dialect, {
      id: 1,
    });

    expectsql(sql, {
      default: `SELECT "it's :id" FROM users WHERE id = 1`,
    });
  });

  if (dialect.name === 'mysql' || dialect.name === 'mariadb') {
    it('considers \\ to escape the next character in double-quoted strings', () => {
      const sql = injectReplacements(
        `SELECT "a \\" :id" FROM users WHERE id = :id AND name = "\\\\" AND age = :id`,
        dialect,
        { id: 1 },
      );

      expect(sql).to.equal(
        `SELECT "a \\" :id" FROM users WHERE id = 1 AND name = "\\\\" AND age = 1`,
      );
    });
  }

  if (dialect.name !== 'mysql' && dialect.name !== 'mariadb') {
    it('considers -- to start a single line comment even if it is not followed by a space', () => {
      const sql = injectReplacements(
        `
      SELECT * FROM users --":id'
      WHERE id = :id
    `,
        dialect,
        { id: 1 },
      );

      expectsql(sql, {
        default: `
        SELECT * FROM users --":id'
        WHERE id = 1
      `,
      });
    });
  }

  if (!endsCommentAtCarriageReturn) {
    it('does not end a -- comment at a carriage return', () => {
      const sql = `SELECT 1 -- \r, :id`;

      expect(injectReplacements(sql, dialect, { id: 1 })).to.equal(sql);
    });
  }

  if (getTestDialect() === 'sqlite3') {
    for (const identifier of ['[a"b]', '[a--b]', '[a :id b]']) {
      it(`does not parse the content of the bracket-quoted identifier ${identifier}`, () => {
        const sql = `SELECT ${identifier}, :id`;

        expect(injectReplacements(sql, dialect, { id: 1 })).to.equal(`SELECT ${identifier}, 1`);
      });
    }
  }

  if (dialect.name === 'mssql') {
    for (const identifier of ['[a]]"b]', '[a]] :id b]']) {
      it(`considers ]] to be an escaped bracket in the identifier ${identifier}`, () => {
        const sql = `SELECT ${identifier}, :id`;

        expect(injectReplacements(sql, dialect, { id: 1 })).to.equal(`SELECT ${identifier}, 1`);
      });
    }
  }

  describe('single line comments containing a double quote', () => {
    const isMySqlLike = dialect.name === 'mysql' || dialect.name === 'mariadb';
    const cases: Array<[title: string, comment: string, isSupported: boolean]> = [
      ['ends a -- comment at a carriage return', `--"\r`, endsCommentAtCarriageReturn],
      ['considers -- followed by a tab to start a comment', `--\t"\n`, true],
      ['considers # to start a comment', `#"\n`, isMySqlLike],
    ];

    for (const [title, comment, isSupported] of cases) {
      if (!isSupported) {
        continue;
      }

      it(title, () => {
        const sql = `SELECT 1 ${comment}, :id`;

        expect(injectReplacements(sql, dialect, { id: 1 })).to.equal(
          `SELECT 1 ${comment}${injectReplacements(`, :id`, dialect, { id: 1 })}`,
        );
      });
    }
  });

  it('does not consider the token to be a replacement if it is in string but a previous comment included a string delimiter', () => {
    const sql = injectReplacements(
      `
      SELECT * FROM users -- '
      WHERE id = ' :id '
    `,
      dialect,
      { id: 1 },
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users -- '
        WHERE id = ' :id '
      `,
    });
  });

  it('does not consider the token to be a replacement if it is in a single line comment', () => {
    const sql = injectReplacements(
      `
      SELECT * FROM users /*
      WHERE id = :id
      */
      WHERE id = :id
    `,
      dialect,
      { id: 1 },
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users /*
        WHERE id = :id
        */
        WHERE id = 1
      `,
    });
  });

  it('does not consider the token to be a replacement if it is in a "//" comment, in dialects that support them', () => {
    const sql = injectReplacements(
      `
      SELECT * FROM users // WHERE id = :id
      WHERE id = :id
    `,
      dialect,
      { id: 1 },
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users // WHERE id = 1
        WHERE id = 1
      `,
      snowflake: `
        SELECT * FROM users // WHERE id = :id
        WHERE id = 1
      `,
    });
  });

  it('does not consider a string delimiter to start a string if it is in a "//" comment, in dialects that support them', () => {
    const test = () => injectReplacements(`SELECT 1 // it's\n, :id`, dialect, { id: 1 });

    expectPerDialect(test, {
      // "//" does not start a comment in these dialects, so the quote starts a string
      default: new Error(`The following SQL query includes an unterminated string literal:
SELECT 1 // it's
, :id`),

      snowflake: toMatchSql(`SELECT 1 // it's\n, 1`),
    });
  });

  it('does not consider the "//" of an unquoted URL to start a comment', () => {
    const sql = injectReplacements(
      `PUT file:///tmp/data//users.csv @stage PARALLEL = :parallel`,
      dialect,
      { parallel: 4 },
    );

    expectsql(sql, {
      default: `PUT file:///tmp/data//users.csv @stage PARALLEL = 4`,
    });
  });

  it('does not consider the end of a block comment to be the start of another comment', () => {
    for (const expression of ['8 /* a *//2', '8 /* a */*2', '8 /* a *//* b */']) {
      expect(injectReplacements(`SELECT ${expression}, :id`, dialect, { id: 1 })).to.equal(
        `SELECT ${expression}, 1`,
      );
    }
  });

  it('does not interpret ::x as a replacement, as it is a cast', () => {
    expect(injectReplacements(`('foo')::string`, dialect, [0])).to.equal(`('foo')::string`);
  });
});

describe('injectReplacements (positional replacements)', () => {
  it('escapes values that resemble date expressions', () => {
    const value = "TO_TIMESTAMP_TZ(?,'YYYY-MM-DD HH24:MI:SS.FFTZH:TZM')";
    const sql = injectReplacements('SELECT ?', dialect, [value]);

    expectsql(sql, {
      default: `SELECT 'TO_TIMESTAMP_TZ(?,''YYYY-MM-DD HH24:MI:SS.FFTZH:TZM'')'`,
      'mariadb mysql': `SELECT 'TO_TIMESTAMP_TZ(?,\\'YYYY-MM-DD HH24:MI:SS.FFTZH:TZM\\')'`,
      mssql: `SELECT N'TO_TIMESTAMP_TZ(?,''YYYY-MM-DD HH24:MI:SS.FFTZH:TZM'')'`,
    });
  });

  it('parses positional replacements', () => {
    const sql = injectReplacements(
      `SELECT ${dialect.TICK_CHAR_LEFT}?${dialect.TICK_CHAR_RIGHT} FROM users WHERE id = '?' OR id = ? OR id = '''?''' OR id2 = ?`,
      dialect,
      [1, 2],
    );

    expectsql(sql, {
      default: `SELECT [?] FROM users WHERE id = '?' OR id = 1 OR id = '''?''' OR id2 = 2`,
    });
  });

  it('escapes replacement values that look like placeholders or SQL expressions', () => {
    const sql = injectReplacements(
      `SELECT * FROM users WHERE a = ? AND b = ? AND c = ? AND d = ?`,
      dialect,
      ['?', '$1', ':id', `TO_DATE('2024/01/01','YYYY/MM/DD')`],
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE a = '?' AND b = '$1' AND c = ':id' AND d = 'TO_DATE(''2024/01/01'',''YYYY/MM/DD'')'`,
      'mariadb mysql': `SELECT * FROM users WHERE a = '?' AND b = '$1' AND c = ':id' AND d = 'TO_DATE(\\'2024/01/01\\',\\'YYYY/MM/DD\\')'`,
      mssql: `SELECT * FROM users WHERE a = N'?' AND b = N'$1' AND c = N':id' AND d = N'TO_DATE(''2024/01/01'',''YYYY/MM/DD'')'`,
    });
  });

  it('parses positional replacements followed by cast syntax', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE id = ?::string`, dialect, [1]);

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = 1::string`,
    });
  });

  it('parses named replacements following JSON extraction', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE json_col->>?`, dialect, ['name']);

    expectsql(sql, {
      default: `SELECT * FROM users WHERE json_col->>'name'`,
      mssql: `SELECT * FROM users WHERE json_col->>N'name'`,
    });
  });

  it('parses positional replacements followed by a semicolon', () => {
    const sql = injectReplacements('SELECT * FROM users WHERE id = ?;', dialect, [1]);

    expectsql(sql, {
      default: 'SELECT * FROM users WHERE id = 1;',
      ibmi: 'SELECT * FROM users WHERE id = 1;', // 'default' removes the ; for ibmi
    });
  });

  // this is an officially supported workaround.
  // The right way to support ARRAY in replacement is https://github.com/sequelize/sequelize/issues/14410
  if (sequelize.dialect.supports.dataTypes.ARRAY) {
    it('parses positional replacements inside ARRAY[]', () => {
      const sql = injectReplacements(
        'SELECT * FROM users WHERE id = ARRAY[?]::int[] OR ARRAY[?,?]::int[] OR ARRAY[?, ?]::int[];',
        dialect,
        [1, 1, 4, 1, 4],
      );

      expectsql(sql, {
        default:
          'SELECT * FROM users WHERE id = ARRAY[1]::int[] OR ARRAY[1,4]::int[] OR ARRAY[1, 4]::int[];',
      });
    });
  }

  it(`does not consider the token to be a replacement if it does not follow '(', ',', '=' or whitespace`, () => {
    const sql = injectReplacements(
      `SELECT * FROM users WHERE id = fn(?) OR id = fn('a',?) OR id=? OR id = ?`,
      dialect,
      [2, 1, 3, 4],
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = fn(2) OR id = fn('a',1) OR id=3 OR id = 4`,
    });
  });

  it('does not consider the token to be a replacement if it is part of a $ quoted string', () => {
    const sql = injectReplacements(
      `SELECT * FROM users WHERE id = $tag$ ? $tag$ OR id = $$ ? $$`,
      dialect,
      [1],
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = $tag$ ? $tag$ OR id = $$ ? $$`,
    });
  });

  it('does not consider the token to be a replacement if it is part of a nested $ quoted string', () => {
    const sql = injectReplacements(
      `SELECT * FROM users WHERE id = $tag1$ $tag2$ ? $tag2$ $tag1$`,
      dialect,
      [1],
    );

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = $tag1$ $tag2$ ? $tag2$ $tag1$`,
    });
  });

  it('does consider the token to be a replacement if it is in between two identifiers that look like $ quoted strings', () => {
    const sql = injectReplacements(`SELECT z$$ ? x$$ * FROM users`, dialect, [1]);

    expectsql(sql, {
      default: `SELECT z$$ 1 x$$ * FROM users`,
    });
  });

  it('does not consider the token to be a replacement if it is in an unnamed $ quoted string', () => {
    const sql = injectReplacements(`SELECT $$ ? $$`, dialect, [1]);

    expectsql(sql, {
      default: `SELECT $$ ? $$`,
    });
  });

  it('does consider the token to be a replacement if it is located after a $ quoted string', () => {
    const sql = injectReplacements(
      `SELECT $$ abc $$ AS string FROM users WHERE id = ?`,
      dialect,
      [1],
    );

    expectsql(sql, {
      default: `SELECT $$ abc $$ AS string FROM users WHERE id = 1`,
    });
  });

  it('does not consider the token to be a replacement if it is part of a string with a backslash escaped quote', () => {
    const test = () =>
      injectReplacements(`SELECT * FROM users WHERE id = '\\' ?' OR id = ?`, dialect, [1]);

    expectPerDialect(test, {
      default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = '\\' ?' OR id = ?`),

      'mysql mariadb snowflake': toMatchSql(`SELECT * FROM users WHERE id = '\\' ?' OR id = 1`),
    });
  });

  it('does not consider the token to be a replacement if it is part of a string with a backslash escaped quote, in dialects that support standardConformingStrings = false', () => {
    if (!supportsNonStandardConformingStrings()) {
      return;
    }

    const test = () =>
      injectReplacements(
        `SELECT * FROM users WHERE id = '\\' ?' OR id = ?`,
        getNonStandardConfirmingStringDialect(),
        [1],
      );

    expectPerDialect(test, {
      default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = '\\' ?' OR id = ?`),

      'mysql mariadb postgres snowflake': toMatchSql(
        `SELECT * FROM users WHERE id = '\\' ?' OR id = 1`,
      ),
    });
  });

  it('does not consider the token to be a replacement if it is part of an E-prefixed string with a backslash escaped quote, in dialects that support E-prefixed strings', () => {
    expectPerDialect(
      () => injectReplacements(`SELECT * FROM users WHERE id = E'\\' ?' OR id = ?`, dialect, [1]),
      {
        default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = E'\\' ?' OR id = ?`),

        'mysql mariadb postgres snowflake': toMatchSql(
          `SELECT * FROM users WHERE id = E'\\' ?' OR id = 1`,
        ),
      },
    );
  });

  it('considers the token to be a replacement if it is outside a string ending with an escaped backslash', () => {
    const sql = injectReplacements(`SELECT * FROM users WHERE id = '\\\\' OR id = ?`, dialect, [1]);

    expectsql(sql, {
      default: `SELECT * FROM users WHERE id = '\\\\' OR id = 1`,
    });
  });

  it('does not consider the token to be a replacement if it is part of a string with an escaped backslash followed by a backslash escaped quote', () => {
    const test = () =>
      injectReplacements(`SELECT * FROM users WHERE id = '\\\\\\' ?' OR id = ?`, dialect, [1]);

    expectPerDialect(test, {
      default: new Error(`The following SQL query includes an unterminated string literal:
SELECT * FROM users WHERE id = '\\\\\\' ?' OR id = ?`),

      'mysql mariadb snowflake': `SELECT * FROM users WHERE id = '\\\\\\' ?' OR id = 1`,
    });
  });

  it('does not consider the token to be a replacement if it is in a single line comment', () => {
    const sql = injectReplacements(
      `
      SELECT * FROM users -- WHERE id = ?
      WHERE id = ?
    `,
      dialect,
      [1],
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users -- WHERE id = ?
        WHERE id = 1
      `,
    });
  });

  it('does not consider the token to be a replacement if it is in a double-quoted string or identifier', () => {
    const sql = injectReplacements(`SELECT "what's ? " FROM users WHERE id = ?`, dialect, [1]);

    expectsql(sql, {
      default: `SELECT "what's ? " FROM users WHERE id = 1`,
    });
  });

  if (dialect.name !== 'mysql' && dialect.name !== 'mariadb') {
    it('considers -- to start a single line comment even if it is not followed by a space', () => {
      const sql = injectReplacements(
        `
      SELECT * FROM users --"?'
      WHERE id = ?
    `,
        dialect,
        [1],
      );

      expectsql(sql, {
        default: `
        SELECT * FROM users --"?'
        WHERE id = 1
      `,
      });
    });
  }

  if (!endsCommentAtCarriageReturn) {
    it('does not end a -- comment at a carriage return', () => {
      const sql = `SELECT 1 -- \r, ?`;

      expect(injectReplacements(sql, dialect, [1])).to.equal(sql);
    });
  }

  if (getTestDialect() === 'sqlite3') {
    for (const identifier of ['[a"b]', '[a--b]', '[a ? b]']) {
      it(`does not parse the content of the bracket-quoted identifier ${identifier}`, () => {
        const sql = `SELECT ${identifier}, ?`;

        expect(injectReplacements(sql, dialect, [1])).to.equal(`SELECT ${identifier}, 1`);
      });
    }
  }

  if (dialect.name === 'mssql') {
    for (const identifier of ['[a]]"b]', '[a]] ? b]']) {
      it(`considers ]] to be an escaped bracket in the identifier ${identifier}`, () => {
        const sql = `SELECT ${identifier}, ?`;

        expect(injectReplacements(sql, dialect, [1])).to.equal(`SELECT ${identifier}, 1`);
      });
    }
  }

  describe('single line comments containing a double quote', () => {
    const isMySqlLike = dialect.name === 'mysql' || dialect.name === 'mariadb';
    const cases: Array<[title: string, comment: string, isSupported: boolean]> = [
      ['ends a -- comment at a carriage return', `--"\r`, endsCommentAtCarriageReturn],
      ['considers -- followed by a tab to start a comment', `--\t"\n`, true],
      ['considers # to start a comment', `#"\n`, isMySqlLike],
    ];

    for (const [title, comment, isSupported] of cases) {
      if (!isSupported) {
        continue;
      }

      it(title, () => {
        const sql = `SELECT 1 ${comment}, ?`;

        expect(injectReplacements(sql, dialect, [1])).to.equal(
          `SELECT 1 ${comment}${injectReplacements(`, ?`, dialect, [1])}`,
        );
      });
    }
  });

  it('does not consider the token to be a replacement if it is in string but a previous comment included a string delimiter', () => {
    const sql = injectReplacements(
      `
      SELECT * FROM users -- '
      WHERE id = ' ? '
    `,
      dialect,
      [1],
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users -- '
        WHERE id = ' ? '
      `,
    });
  });

  it('does not consider the token to be a replacement if it is in a single line comment', () => {
    const sql = injectReplacements(
      `
      SELECT * FROM users /*
      WHERE id = ?
      */
      WHERE id = ?
    `,
      dialect,
      [1],
    );

    expectsql(sql, {
      default: `
        SELECT * FROM users /*
        WHERE id = ?
        */
        WHERE id = 1
      `,
    });
  });

  // https://github.com/sequelize/sequelize/issues/14358
  it('does not parse ?& and ?| operators as replacements (#14358)', async () => {
    const sql = injectReplacements(
      'SELECT * FROM products WHERE tags ?& ARRAY[1] AND tags ?| ARRAY[1] AND id = ?;',
      dialect,
      [1],
    );

    expectsql(sql, {
      default: 'SELECT * FROM products WHERE tags ?& ARRAY[1] AND tags ?| ARRAY[1] AND id = 1;',
      // 'default' removes the trailing ; for ibmi, but we actually need to test it's there this time, to ensure '?;' is treated as a replacement + ';'
      ibmi: 'SELECT * FROM products WHERE tags ?& ARRAY[1] AND tags ?| ARRAY[1] AND id = 1;',
    });
  });

  it('formats where clause correctly when the value is falsy', () => {
    expect(injectReplacements('foo = ?', dialect, [0])).to.equal('foo = 0');
  });

  it('formats arrays as an expression when they are wrapped with list(), instead of an ARRAY data type', async () => {
    const sql = injectReplacements(
      'INSERT INTO users (username, email, created_at, updated_at) VALUES ?;',
      dialect,
      [
        [
          list(['john', 'john@gmail.com', '2012-01-01 10:10:10', '2012-01-01 10:10:10']),
          list(['michael', 'michael@gmail.com', '2012-01-01 10:10:10', '2012-01-01 10:10:10']),
        ],
      ],
    );

    expectsql(sql, {
      default: `
        INSERT INTO users (username, email, created_at, updated_at)
        VALUES
          ('john', 'john@gmail.com', '2012-01-01 10:10:10', '2012-01-01 10:10:10'),
          ('michael', 'michael@gmail.com', '2012-01-01 10:10:10', '2012-01-01 10:10:10');`,
      // 'default' removes the trailing ; for ibmi, but we actually need to test it's there this time, to ensure '?;' is treated as a replacement + ';'
      ibmi: `
        INSERT INTO users (username, email, created_at, updated_at)
        VALUES
          ('john', 'john@gmail.com', '2012-01-01 10:10:10', '2012-01-01 10:10:10'),
          ('michael', 'michael@gmail.com', '2012-01-01 10:10:10', '2012-01-01 10:10:10');`,
      mssql: `
        INSERT INTO users (username, email, created_at, updated_at)
        VALUES
          (N'john', N'john@gmail.com', N'2012-01-01 10:10:10', N'2012-01-01 10:10:10'),
          (N'michael', N'michael@gmail.com', N'2012-01-01 10:10:10', N'2012-01-01 10:10:10');`,
    });
  });
});

describe('hasForeignKeyReference', () => {
  it('detects a REFERENCES clause', () => {
    expect(hasForeignKeyReference('INTEGER REFERENCES `levels` (`id`) ON DELETE CASCADE')).to.equal(
      true,
    );
  });

  it('detects a REFERENCES clause that follows a string literal', () => {
    expect(hasForeignKeyReference("VARCHAR(10) DEFAULT 'it''s' REFERENCES levels (id)")).to.equal(
      true,
    );
  });

  it('ignores REFERENCES inside single-quoted string literals', () => {
    expect(hasForeignKeyReference("ENUM('REFERENCES')")).to.equal(false);
    expect(hasForeignKeyReference("VARCHAR(255) DEFAULT 'REFERENCES'")).to.equal(false);
    expect(hasForeignKeyReference("VARCHAR(255) DEFAULT 'a REFERENCES b'")).to.equal(false);
    expect(hasForeignKeyReference("VARCHAR(255) DEFAULT 'it''s REFERENCES'")).to.equal(false);
  });

  it('ignores words that merely contain REFERENCES', () => {
    expect(hasForeignKeyReference("ENUM('PREFERENCES')")).to.equal(false);
  });

  it('ignores REFERENCES after a backslash-escaped quote when backslash escapes are enabled', () => {
    expect(
      hasForeignKeyReference("ENUM('it\\'s REFERENCES')", { backslashEscapes: true }),
    ).to.equal(false);
  });

  it('treats a backslash before a closing quote as a complete literal by default', () => {
    expect(hasForeignKeyReference("VARCHAR(255) DEFAULT 'C:\\' REFERENCES users (id)")).to.equal(
      true,
    );
  });

  it('detects a REFERENCES clause after an escaped backslash when backslash escapes are enabled', () => {
    expect(
      hasForeignKeyReference("VARCHAR(255) DEFAULT 'a\\\\' REFERENCES users (id) COMMENT 'x'", {
        backslashEscapes: true,
      }),
    ).to.equal(true);
  });
});

describe('findForeignKeyReference', () => {
  it('returns the index of REFERENCES when there is no literal', () => {
    expect(findForeignKeyReference('INTEGER REFERENCES levels (id)')).to.equal(8);
  });

  it('returns the index of the REFERENCES clause that follows a literal containing REFERENCES', () => {
    const definition = "VARCHAR(255) DEFAULT 'REFERENCES' REFERENCES levels (id)";

    expect(findForeignKeyReference(definition)).to.equal(definition.lastIndexOf('REFERENCES'));
  });

  it('returns the index of the REFERENCES clause after a doubled-quote escape in a literal', () => {
    const definition = "DEFAULT 'it''s REFERENCES' REFERENCES levels (id)";

    expect(findForeignKeyReference(definition)).to.equal(definition.lastIndexOf('REFERENCES'));
  });

  it('returns -1 when REFERENCES only appears inside a literal', () => {
    expect(findForeignKeyReference("ENUM('REFERENCES')")).to.equal(-1);
  });

  it('returns the index of the REFERENCES clause after a backslash-escaped quote when backslash escapes are enabled', () => {
    const definition = "ENUM('it\\'s REFERENCES') REFERENCES levels (id)";

    expect(findForeignKeyReference(definition, { backslashEscapes: true })).to.equal(
      definition.lastIndexOf('REFERENCES'),
    );
  });
});

function supportsNonStandardConformingStrings() {
  return (sequelize.dialect.constructor as typeof AbstractDialect)
    .getSupportedOptions()
    .includes('standardConformingStrings');
}

function getNonStandardConfirmingStringDialect() {
  return createSequelizeInstance({
    // @ts-expect-error -- postgres-specific option
    standardConformingStrings: false,
  }).dialect;
}
