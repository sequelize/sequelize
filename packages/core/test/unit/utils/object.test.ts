import {
  defaults,
  merge,
  mergeDefaults,
  removeNullish,
  removeUndefined,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/object.js';
import { expect } from 'chai';

describe('mergeDefaults', () => {
  it('only adds missing properties, at any depth', () => {
    const target = { type: 'a', allowNull: null, references: { table: 'users', key: undefined } };
    const result = mergeDefaults<object>(target, {
      type: 'b',
      allowNull: true,
      unique: true,
      references: { table: 'projects', key: 'id' },
    });

    expect(result).to.equal(target);
    expect(result).to.deep.equal({
      type: 'a',
      allowNull: null,
      unique: true,
      references: { table: 'users', key: 'id' },
    });
  });

  it('copies plain objects and arrays, and keeps other values by reference', () => {
    class Type {}

    const source = { a: { type: new Type() }, b: [{ c: 1 }], d: Type };
    const result = mergeDefaults<any>({}, source);

    expect(result).to.deep.equal(source);
    expect(result.a).to.not.equal(source.a);
    expect(result.a.type).to.equal(source.a.type);
    expect(result.b).to.not.equal(source.b);
    expect(result.b[0]).to.not.equal(source.b[0]);
    expect(result.d).to.equal(Type);
  });

  it('supports properties named like the methods of Object.prototype', () => {
    expect(mergeDefaults<object>({}, { valueOf: { a: 1 }, toString: 'b' })).to.deep.equal({
      valueOf: { a: 1 },
      toString: 'b',
    });
  });

  it('does not modify prototypes', () => {
    const source = JSON.parse(
      '{ "__proto__": { "polluted": 1 }, "constructor": { "prototype": { "polluted": 1 } } }',
    );
    const result = mergeDefaults<any>({}, source);

    expect(result.polluted).to.equal(undefined);
    expect((Object.prototype as any).polluted).to.equal(undefined);
  });
});

describe('merge', () => {
  it('merges plain objects without modifying its arguments', () => {
    const a = { x: { a: 1, b: 1 }, y: true };
    const b = { x: { b: 2 }, y: false, z: undefined };

    expect(merge(a, b)).to.deep.equal({ x: { a: 1, b: 2 }, y: false });
    expect(a).to.deep.equal({ x: { a: 1, b: 1 }, y: true });
    expect(b).to.deep.equal({ x: { b: 2 }, y: false, z: undefined });
  });
});

describe('defaults', () => {
  it('replaces undefined values and values inherited from Object.prototype', () => {
    expect(
      defaults({ a: undefined, b: null }, { a: 1, b: 1, toString: 'c' }, { a: 2, d: 2 }),
    ).to.deep.include({ a: 1, b: null, toString: 'c', d: 2 });
  });
});

describe('removeUndefined & removeNullish', () => {
  it('returns a copy without the undefined or nullish properties', () => {
    const symbols = [Symbol('a'), Symbol('b'), Symbol('c')];
    const value = {
      a: undefined,
      b: null,
      c: 0,
      [symbols[0]]: undefined,
      [symbols[1]]: null,
      [symbols[2]]: 1,
    };
    const original = { ...value };

    expect(removeUndefined(value)).to.deep.equal({
      b: null,
      c: 0,
      [symbols[1]]: null,
      [symbols[2]]: 1,
    });
    expect(removeNullish(value)).to.deep.equal({ c: 0, [symbols[2]]: 1 });
    expect(value).to.deep.equal(original);
  });

  it('drops the __proto__ key', () => {
    const value = JSON.parse('{ "__proto__": { "a": 1 }, "b": 2 }');

    for (const result of [removeUndefined(value), removeNullish(value)]) {
      expect(Object.keys(result)).to.deep.equal(['b']);
      expect(Object.getPrototypeOf(result)).to.equal(Object.prototype);
    }
  });

  it('includes inherited properties', () => {
    const value = Object.assign(Object.create({ a: 1, b: undefined }), { c: 2 });

    expect(removeUndefined(value)).to.deep.equal({ a: 1, c: 2 });
    expect(removeNullish(value)).to.deep.equal({ a: 1, c: 2 });
  });
});
