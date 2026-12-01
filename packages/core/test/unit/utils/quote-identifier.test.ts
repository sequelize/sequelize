import { quoteIdentifier } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/dialect.js';
import { expect } from 'chai';
import { sequelize } from '../../support';

const dialect = sequelize.dialect;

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

    it('doubles both ticks', () => {
      expect(quoteIdentifier('a]b', '[', ']')).to.equal('[a]]b]');
      expect(quoteIdentifier('a[b', '[', ']')).to.equal('[a[[b]');
      expect(quoteIdentifier('[a]', '[', ']')).to.equal('[[[a]]]');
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

  describe('identifier injection', () => {
    // An identifier that tries to close the quote and append SQL must stay a single quoted identifier.
    const payloads = [
      'name"; DROP TABLE "users"; --',
      'name` ; DROP TABLE `users`; --',
      'name]; DROP TABLE [users]; --',
      '"',
      '""',
      '"\u0000"',
    ];

    for (const payload of payloads) {
      it(`keeps ${JSON.stringify(payload)} inside one identifier with the dialect's ticks`, () => {
        const { TICK_CHAR_LEFT: left, TICK_CHAR_RIGHT: right } = dialect;
        const quoted = quoteIdentifier(payload, left, right);

        expect(quoted.startsWith(left)).to.equal(true);
        expect(quoted.endsWith(right)).to.equal(true);

        // Remove the outer ticks; every remaining tick must come in an escaped (doubled) pair.
        const inner = quoted.slice(left.length, -right.length);
        for (const tick of new Set([left, right])) {
          const withoutEscaped = inner.split(tick + tick).join('');
          expect(withoutEscaped.includes(tick), `unescaped ${tick} in ${quoted}`).to.equal(false);
        }

        // Unescaping gives back the original identifier.
        let unescaped = inner.split(left + left).join(left);
        if (right !== left) {
          unescaped = unescaped.split(right + right).join(right);
        }

        expect(unescaped).to.equal(payload);
      });
    }

    it('quotes through the dialect the same way', () => {
      expect(dialect.queryGenerator.quoteIdentifier('a"b`c]d')).to.equal(
        quoteIdentifier('a"b`c]d', dialect.TICK_CHAR_LEFT, dialect.TICK_CHAR_RIGHT),
      );
    });
  });
});
