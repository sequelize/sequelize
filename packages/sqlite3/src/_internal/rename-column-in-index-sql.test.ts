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
});
