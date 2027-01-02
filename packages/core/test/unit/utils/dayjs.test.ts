import {
  isValidTimeZone,
  normalizeTimeZone,
  wallClockToDate,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/dayjs.js';
import { expect } from 'chai';
import { useProcessTimezone } from '../../support.js';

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

describe('wallClockToDate', () => {
  for (const processTimeZone of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
    describe(`process timezone ${processTimeZone}`, () => {
      useProcessTimezone(processTimeZone);

      for (const { wallClock, timeZone, expected, reason } of [
        { wallClock: '2022-01-15T10:20:30.123Z', expected: '2022-01-15T15:20:30.123Z' },
        { wallClock: '2022-07-15T10:20:30.123Z', expected: '2022-07-15T14:20:30.123Z' },
        { wallClock: '2022-03-13T01:59:00.000Z', expected: '2022-03-13T06:59:00.000Z' },
        { wallClock: '2022-03-13T03:00:00.000Z', expected: '2022-03-13T07:00:00.000Z' },
        {
          wallClock: '2022-03-13T02:30:00.000Z',
          expected: '2022-03-13T07:30:00.000Z',
          reason: 'skipped',
        },
        {
          wallClock: '2022-11-06T01:30:00.000Z',
          expected: '2022-11-06T05:30:00.000Z',
          reason: 'occurs twice',
        },
        { wallClock: '2022-11-06T02:00:00.000Z', expected: '2022-11-06T07:00:00.000Z' },
        {
          wallClock: '1960-07-15T10:20:30.123Z',
          expected: '1960-07-15T14:20:30.123Z',
          reason: 'before 1970',
        },
        {
          timeZone: 'Etc/UTC',
          wallClock: '0099-01-15T10:20:30.123Z',
          expected: '0099-01-15T10:20:30.123Z',
          reason: 'year below 100',
        },
        {
          timeZone: 'Asia/Tokyo',
          wallClock: '+012022-01-15T10:20:30.123Z',
          expected: '+012022-01-15T01:20:30.123Z',
          reason: 'year above 9999',
        },
      ]) {
        const zone = timeZone ?? 'America/New_York';

        it(`converts ${wallClock.slice(0, -1)} in ${zone}${reason ? ` (${reason})` : ''}`, () => {
          expect(wallClockToDate(new Date(wallClock), zone).toISOString()).to.equal(expected);
        });
      }
    });
  }
});
