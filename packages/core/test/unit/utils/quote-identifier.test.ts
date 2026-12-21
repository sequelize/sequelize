import { quoteIdentifier } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/dialect.js';
import { expect } from 'chai';

describe('quoteIdentifier', () => {
  describe('same left and right tick', () => {
    it('wraps an identifier that contains no tick', () => {
      expect(quoteIdentifier('users', '"', '"')).to.equal('"users"');
      expect(quoteIdentifier('users', '`', '`')).to.equal('`users`');
    });

    it('wraps an empty identifier', () => {
      expect(quoteIdentifier('', '"', '"')).to.equal('""');
    });

    it('doubles every tick inside the identifier', () => {
      expect(quoteIdentifier('a"b', '"', '"')).to.equal('"a""b"');
      expect(quoteIdentifier('"a"', '"', '"')).to.equal('"""a"""');
      expect(quoteIdentifier('a""b', '"', '"')).to.equal('"a""""b"');
      expect(quoteIdentifier('a`b`c', '`', '`')).to.equal('`a``b``c`');
    });

    it('treats regular expression characters in the identifier and the tick literally', () => {
      expect(quoteIdentifier('a.b*c+d?(e)[f]{g}|h^i$j\\k', '"', '"')).to.equal(
        '"a.b*c+d?(e)[f]{g}|h^i$j\\k"',
      );
      expect(quoteIdentifier('a$b', '$', '$')).to.equal('$a$$b$');
      expect(quoteIdentifier('a.b', '.', '.')).to.equal('.a..b.');
    });

    it('does not escape a different tick', () => {
      expect(quoteIdentifier('a`b', '"', '"')).to.equal('"a`b"');
      expect(quoteIdentifier('a"b', '`', '`')).to.equal('`a"b`');
    });

    it('keeps unicode characters', () => {
      expect(quoteIdentifier('kullanıcı_adı', '"', '"')).to.equal('"kullanıcı_adı"');
      expect(quoteIdentifier('名前"🙂', '"', '"')).to.equal('"名前""🙂"');
    });
  });

  describe('different left and right ticks', () => {
    it('wraps an identifier that contains no tick', () => {
      expect(quoteIdentifier('users', '[', ']')).to.equal('[users]');
    });

    it('doubles the right tick', () => {
      expect(quoteIdentifier('a]b', '[', ']')).to.equal('[a]]b]');
      expect(quoteIdentifier(']]', '[', ']')).to.equal('[]]]]]');
    });
  });

  describe('invalid input', () => {
    for (const value of [null, undefined, 1, true, {}, [], Symbol('id'), () => 'id']) {
      it(`throws for a non-string identifier (${typeof value === 'symbol' ? 'symbol' : (JSON.stringify(value) ?? String(value))})`, () => {
        expect(() => quoteIdentifier(value as any, '"', '"')).to.throw(
          'quoteIdentifier received a non-string identifier',
        );
      });
    }
  });
});
