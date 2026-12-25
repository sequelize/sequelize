import { parseBigInt } from '@sequelize/utils';
import { expect } from 'chai';

describe('parseBigInt', () => {
  it('should return null when input is not a valid number syntax', () => {
    expect(parseBigInt('not a number')).to.be.null;
    // "BigInt" would have returned 0 instead
    expect(parseBigInt('')).to.be.null;
    expect(parseBigInt('-')).to.be.null;
    expect(parseBigInt(' -1')).to.be.null;
  });

  it('should parse scientific notation without losing precision', () => {
    for (const [input, expected] of [
      ['5e1', 50n],
      ['-5e1', -50n],
      ['1E+3', 1000n],
      ['1.5e2', 150n],
      ['.5e1', 5n],
      ['150e-1', 15n],
      ['-1.50e1', -15n],
      ['9007199254740993e0', 9_007_199_254_740_993n],
      ['-0e1000', 0n],
    ] as const) {
      expect(parseBigInt(input), input).to.equal(expected);
    }
  });

  it('should reject scientific notation with a non-integer value or missing coefficient', () => {
    for (const input of ['1e-1', '1.5e0', '15e-2', '1e-99999999999999999999', 'e1', '-e1']) {
      expect(parseBigInt(input), input).to.be.null;
    }
  });

  it('should not expand exponents larger than a number can have', () => {
    expect(parseBigInt('1e308')).to.equal(10n ** 308n);
    for (const input of ['1e309', '1e10000000', '1e99999999999999999999']) {
      expect(parseBigInt(input), input).to.be.null;
    }
  });

  it('should return null when input is an unsafe integer', () => {
    expect(parseBigInt(Number.MAX_SAFE_INTEGER + 1)).to.be.null;
    expect(parseBigInt(Number.MIN_SAFE_INTEGER - 1)).to.be.null;
  });

  it('should return bigint when input is a safe integer', () => {
    expect(parseBigInt(10)).to.deep.equal(10n);
    expect(parseBigInt(-10)).to.deep.equal(-10n);
    expect(parseBigInt('9007199254740992')).to.deep.equal(9_007_199_254_740_992n);
    expect(parseBigInt('-9007199254740992')).to.deep.equal(-9_007_199_254_740_992n);
  });

  it('should return null when input is a non-integer number', () => {
    expect(parseBigInt(10.5)).to.be.null;
    expect(parseBigInt(Infinity)).to.be.null;
    expect(parseBigInt(-Infinity)).to.be.null;
    expect(parseBigInt(NaN)).to.be.null;
  });

  it('should return null when input is a non-integer string', () => {
    expect(parseBigInt('10.5')).to.be.null;
  });

  it('should return bigint when input is a string representation of an integer', () => {
    expect(parseBigInt('10')).to.deep.equal(BigInt(10));
  });

  it('should return bigint when input is a string representation of a negative integer', () => {
    expect(parseBigInt('-10')).to.deep.equal(BigInt(-10));
  });
});

describe('parseBigInt.orThrow', () => {
  it('should throw an error if the input cannot be a bigint', () => {
    expect(() => parseBigInt.orThrow(Number.MAX_SAFE_INTEGER + 1)).to.throw();
  });

  it('should return bigint if the input can be a bigint', () => {
    expect(parseBigInt.orThrow(10)).to.deep.equal(10n);
    expect(parseBigInt.orThrow('5e1')).to.equal(50n);
  });
});
