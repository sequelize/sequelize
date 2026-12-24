import {
  isValidTimeZone,
  normalizeTimeZone,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/dayjs.js';
import { expect } from 'chai';

describe('isValidTimeZone', () => {
  for (const timeZone of ['America/New_York', 'Asia/Kolkata', 'UTC']) {
    it(`returns true for the time zone name ${timeZone}`, () => {
      expect(isValidTimeZone(timeZone)).to.equal(true);
    });
  }

  // Node 22 and later accept these as time zones in Intl
  for (const timeZone of ['+00:00', '+05:30', '-08:00']) {
    it(`returns false for the UTC offset ${timeZone}`, () => {
      expect(isValidTimeZone(timeZone)).to.equal(false);
    });
  }

  it('returns false for an unknown time zone', () => {
    expect(isValidTimeZone('Invalid/Timezone')).to.equal(false);
  });
});

describe('normalizeTimeZone', () => {
  for (const [timeZone, expected] of [
    ['+05', '+05:00'],
    ['+0530', '+05:30'],
    ['-0800', '-08:00'],
    ['+00', '+00:00'],
    ['+00:15', '+00:15'],
  ]) {
    it(`normalizes ${timeZone} to ${expected}`, () => {
      expect(normalizeTimeZone(timeZone)).to.equal(expected);
    });
  }

  for (const timeZone of ['Asia/Kolkata', 'UTC', 'Invalid/Timezone', '+01:70']) {
    it(`does not change ${timeZone}`, () => {
      expect(normalizeTimeZone(timeZone)).to.equal(timeZone);
    });
  }
});
