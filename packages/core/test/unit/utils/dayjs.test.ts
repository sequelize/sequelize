import { isValidTimeZone } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/dayjs.js';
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
