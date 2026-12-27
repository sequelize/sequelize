'use strict';

const chai = require('chai');
const expect = chai.expect;
const SqlString = require('sequelize/lib/sql-string');

describe('SqlString', () => {
  describe('escape', () => {
    describe('oracle date literals', () => {
      const format = "'YYYY-MM-DD HH24:MI:SS.FFTZH:TZM'";
      const timestamp = value => `TO_TIMESTAMP_TZ('${value}',${format})`;
      const escape = value => SqlString.escape(value, undefined, 'oracle');

      // One of these offsets always differs from the time zone of the process that runs the tests.
      for (const offset of ['+00:00', '+05:30', '-05:00']) {
        it(`accepts a TO_TIMESTAMP_TZ value with the ${offset} offset`, () => {
          const literal = timestamp(`2026-12-27 08:52:23.794 ${offset}`);

          expect(escape(literal)).to.equal(literal);
        });
      }

      for (const timeZone of ['UTC', 'Asia/Kolkata', 'America/New_York']) {
        it(`accepts a TO_TIMESTAMP_TZ value when the process time zone is ${timeZone}`, () => {
          const originalTimeZone = process.env.TZ;
          process.env.TZ = timeZone;

          try {
            const literal = timestamp('2026-12-27 08:52:23.794 +00:00');

            expect(escape(literal)).to.equal(literal);
          } finally {
            if (originalTimeZone === undefined) {
              delete process.env.TZ;
            } else {
              process.env.TZ = originalTimeZone;
            }
          }
        });
      }

      it('rejects a TO_TIMESTAMP_TZ value that is not a date', () => {
        expect(() => escape(timestamp('2026-13-45 08:52:23.794 +00:00'))).to.throw('Invalid date value for TO_TIMESTAMP_TZ');
        expect(() => escape(timestamp('not a date'))).to.throw('Invalid date value for TO_TIMESTAMP_TZ');
      });

      it('rejects a TO_TIMESTAMP_TZ value that is not in the expected format', () => {
        expect(() => escape(timestamp('2026-12-27T08:52:23.794Z'))).to.throw('Invalid date value for TO_TIMESTAMP_TZ');
        expect(() => escape(timestamp('2026-12-27 08:52:23 +00:00'))).to.throw('Invalid date value for TO_TIMESTAMP_TZ');
        expect(() => escape(timestamp('2026-12-27 08:52:23.794 +00:00 OR 1=1'))).to.throw('Invalid date value for TO_TIMESTAMP_TZ');
      });

      it('rejects a TO_TIMESTAMP_TZ call with another format string', () => {
        expect(() => escape("TO_TIMESTAMP_TZ('2026-12-27 08:52:23.794 +00:00','YYYY')")).to.throw('Invalid format string for TO_TIMESTAMP_TZ');
      });

      it('accepts a TO_DATE value', () => {
        const literal = "TO_DATE('2026-12-27','YYYY/MM/DD')";

        expect(escape(literal)).to.equal(literal);
      });

      it('rejects a TO_DATE value that is not a date', () => {
        expect(() => escape("TO_DATE('2026-13-45','YYYY/MM/DD')")).to.throw('Invalid date value for TO_DATE');
      });
    });
  });
});
