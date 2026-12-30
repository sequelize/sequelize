import { expect } from 'chai';
import { useProcessTimezone } from '../support.js';

describe('useProcessTimezone', () => {
  const date = new Date('2012-01-10T00:00:00Z');
  let originalTimezone: string | undefined;
  let originalOffset: number;

  before(() => {
    originalTimezone = process.env.TZ;
    originalOffset = date.getTimezoneOffset();
  });

  describe('within the block', () => {
    useProcessTimezone('Asia/Kolkata');

    it('sets the process time zone', () => {
      expect(process.env.TZ).to.equal('Asia/Kolkata');
      expect(date.getTimezoneOffset()).to.equal(-330);
    });
  });

  describe('after the block', () => {
    it('restores the previous time zone', () => {
      expect(process.env.TZ).to.equal(originalTimezone);
      expect(date.getTimezoneOffset()).to.equal(originalOffset);
    });
  });
});
