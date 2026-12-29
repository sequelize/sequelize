const { uuidv1, uuidv4 } = require('sequelize/lib/utils/uuid');
const { expect } = require('chai');

const UUID_V1 = /^[0-9a-f]{8}-[0-9a-f]{4}-1[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function withoutClockAndNode(uuid) {
  return uuid.slice(0, 18);
}

describe('uuidv4', () => {
  it('creates valid and unique values', () => {
    const values = Array.from({ length: 10000 }, uuidv4);

    expect(values.filter(value => !UUID_V4.test(value))).to.deep.equal([]);
    expect(new Set(values)).to.have.property('size', values.length);
  });
});

describe('uuidv1', () => {
  it('stores the time', () => {
    expect(withoutClockAndNode(uuidv1(Date.UTC(2100, 0, 1)))).to.equal('b5a6c000-dd56-1243');
    expect(withoutClockAndNode(uuidv1(Date.UTC(2020, 1, 2, 3, 4, 5, 678)))).to.equal('ac3c74e0-4568-11ea');
    expect(withoutClockAndNode(uuidv1(0))).to.equal('13814000-1dd2-11b2');
  });

  it('uses the current time by default', () => {
    const before = Date.now();
    const [low, mid, high] = uuidv1().split('-');
    const after = Date.now();
    const ticks = parseInt(high.slice(1) + mid + low, 16);

    expect(ticks / 10000 - 12219292800000).to.be.within(before - 1, after + 1);
  });

  it('creates valid and unique values within one millisecond', () => {
    const now = Date.UTC(2101, 0, 1);
    const values = Array.from({ length: 25000 }, () => uuidv1(now));

    expect(values.filter(value => !UUID_V1.test(value))).to.deep.equal([]);
    expect(new Set(values)).to.have.property('size', values.length);
  });

  it('creates unique values when the clock goes back', () => {
    const now = Date.UTC(2102, 0, 1);
    const values = [now, now - 1, now, now - 1, now].map(ms => uuidv1(ms));

    expect(new Set(values)).to.have.property('size', values.length);
  });

  it('marks the node id as random', () => {
    const node = uuidv1().split('-')[4];

    expect(parseInt(node.slice(0, 2), 16) & 1).to.equal(1);
    expect(uuidv1().split('-')[4]).to.equal(node);
  });
});
