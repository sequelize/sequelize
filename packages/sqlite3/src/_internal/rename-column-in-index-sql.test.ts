import { expect } from 'chai';
import { renameColumnInIndexSql } from './rename-column-in-index-sql';

describe('renameColumnInIndexSql', () => {
  function testRename(columnName: string, before: string, after: string) {
    it(`renames ${columnName} in ${before}`, () => {
      expect(
        renameColumnInIndexSql(
          `CREATE INDEX ${columnName} ON ${columnName} ${before}`,
          columnName,
          '`new`',
        ),
      ).to.equal(`CREATE INDEX ${columnName} ON ${columnName} ${after}`);
    });
  }

  testRename(
    'a',
    "(`a`, b) WHERE a = 'a' AND [A] = x'00'",
    "(`new`, b) WHERE `new` = 'a' AND `new` = x'00'",
  );
  testRename(
    'lower',
    '(a) WHERE lower(a) = 1 AND lower = 1',
    '(a) WHERE lower(a) = 1 AND `new` = 1',
  );
  testRename('Ä', '(Ä) WHERE ä = 1', '(`new`) WHERE ä = 1');
  testRename('a""b', '(`a""b`) WHERE "a""b" = 1', '(`new`) WHERE "a""b" = 1');
  testRename('lower', '(a) WHERE "lower" (a) = lower', '(a) WHERE "lower" (a) = `new`');
  testRename(
    'nocase',
    '(a COLLATE nocase, b collate "nocase") WHERE nocase = 1',
    '(a COLLATE nocase, b collate "nocase") WHERE `new` = 1',
  );
  testRename('desc', '(a DESC) WHERE "desc" = 1', '(a DESC) WHERE `new` = 1');
  testRename(
    'null',
    '(a) WHERE a IS NOT NULL AND `null` = 1',
    '(a) WHERE a IS NOT NULL AND `new` = 1',
  );
  testRename(
    'a',
    "(a) /* a don't */ WHERE a = 1 -- a isn't\nAND a <> 'a'",
    "(`new`) /* a don't */ WHERE `new` = 1 -- a isn't\nAND `new` <> 'a'",
  );
  testRename('a', "(b) WHERE a IN ('a', 'it''s a')", "(b) WHERE `new` IN ('a', 'it''s a')");
  testRename(
    'a',
    '(b COLLATE/* c */a) WHERE a /* c */ (b) = a',
    '(b COLLATE/* c */a) WHERE a /* c */ (b) = `new`',
  );
});
