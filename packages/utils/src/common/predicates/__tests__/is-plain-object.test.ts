import type { AnyRecord } from '@sequelize/utils';
import { isPlainObject, pojo, upcast } from '@sequelize/utils';
import { expect } from 'chai';
import { expectTypeOf } from 'expect-type';

describe('isPlainObject', () => {
  it('returns true for plain object (Object prototype or null prototype)', () => {
    expect(isPlainObject({})).to.be.true;
    expect(isPlainObject(pojo())).to.be.true;
  });

  it('returns false for non-plain object', () => {
    expect(isPlainObject(42)).to.be.false;
    expect(isPlainObject('42')).to.be.false;
    expect(isPlainObject(() => {})).to.be.false;
    expect(isPlainObject(new Date())).to.be.false;
    expect(isPlainObject([])).to.be.false;
  });

  it('describes values that cannot be converted to JSON in its assertion error', () => {
    class Node {
      self = this;
    }

    expect(() => isPlainObject.assert(new Node())).to.throw(
      'to be a plain object (an object built using the literal syntax, or pojo()) but got [object Object] instead',
    );
    expect(() => isPlainObject.assert(1n)).to.throw('but got 1n instead');
  });

  it('narrows the TypeScript type', () => {
    const value = upcast<AnyRecord | null>(null);
    if (isPlainObject(value)) {
      expectTypeOf(value).toEqualTypeOf<AnyRecord>();
    } else {
      expectTypeOf(value).toEqualTypeOf<null>();
    }
  });
});
