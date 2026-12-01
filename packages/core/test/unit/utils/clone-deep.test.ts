import { Op, sql } from '@sequelize/core';
import { cloneDeep } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/object.js';
import { expect } from 'chai';
import cloneDeepWith from 'lodash/cloneDeepWith';
import isPlainObject from 'lodash/isPlainObject';
import { runInNewContext } from 'node:vm';
import { sequelize } from '../../support';

// The implementation cloneDeep had before it stopped using lodash. The new one must give the same result.
function lodashCloneDeep<T>(obj: T, onlyPlain?: boolean): T {
  return cloneDeepWith(obj, elem => {
    if (Array.isArray(elem) || isPlainObject(elem)) {
      return;
    }

    if (onlyPlain || typeof elem === 'object') {
      return elem;
    }

    if (elem && typeof elem.clone === 'function') {
      return elem.clone();
    }
  });
}

// Compares two clone results: same prototypes, same own keys in the same order (symbols included),
// same enumerability, plain objects and arrays compared recursively, everything else by identity,
// and the same sharing / cycles.
function expectSameShape(
  expected: unknown,
  actual: unknown,
  path = 'root',
  seen = new Map<unknown, unknown>(),
): void {
  if (typeof expected !== 'object' || expected === null) {
    if (typeof expected === 'function') {
      expect(actual, path).to.equal(expected);
    } else {
      expect(actual, path).to.deep.equal(expected);
    }

    return;
  }

  if (seen.has(expected)) {
    expect(actual, `${path} shares the same object`).to.equal(seen.get(expected));

    return;
  }

  seen.set(expected, actual);
  expect(Object.getPrototypeOf(actual), `${path} prototype`).to.equal(
    Object.getPrototypeOf(expected),
  );
  expect(Reflect.ownKeys(actual as object), `${path} keys`).to.deep.equal(
    Reflect.ownKeys(expected),
  );

  for (const key of Reflect.ownKeys(expected)) {
    const expectedDescriptor = Object.getOwnPropertyDescriptor(expected, key)!;
    const actualDescriptor = Object.getOwnPropertyDescriptor(actual, key)!;
    const keyPath = `${path}.${String(key)}`;

    expect(actualDescriptor.enumerable, `${keyPath} enumerable`).to.equal(
      expectedDescriptor.enumerable,
    );

    const value = expectedDescriptor.value;
    if (Array.isArray(value) || isPlainObject(value)) {
      expectSameShape(value, actualDescriptor.value, keyPath, seen);
    } else {
      expect(actualDescriptor.value, `${keyPath} identity`).to.equal(value);
    }
  }
}

const User = sequelize.define('CloneDeepUser', {}, { timestamps: false });

function makeCases(): Record<string, unknown> {
  const date = new Date(0);
  const shared = { shared: true };
  const cyclic: Record<string, unknown> = { name: 'cyclic' };
  cyclic.self = cyclic;
  cyclic.list = [cyclic, shared, shared];

  function withClone() {}

  withClone.clone = () => 'cloned';

  // clone() without a result: lodash keeps a nested function by reference and copies the own
  // enumerable properties of a root one
  function cloneReturnsUndefined() {}

  cloneReturnsUndefined.clone = () => undefined;
  cloneReturnsUndefined.flag = { a: 1 };

  function withProps() {}

  withProps.nested = { a: 1 };

  const nullPrototype = Object.create(null);
  nullPrototype.list = [1, { a: 2 }];

  const nonEnumerable = { visible: 1 };
  Object.defineProperty(nonEnumerable, 'hidden', { value: 2, enumerable: false });
  Object.defineProperty(nonEnumerable, Symbol('hidden'), { value: 3, enumerable: false });

  // eslint-disable-next-line no-sparse-arrays -- a hole must become undefined, like lodash
  const sparse = [1, , 3];

  // plain for lodash, with options on its prototype: the prototype must be kept
  const inherited = Object.create({ constructor: Object, where: { id: 1 } });
  inherited.limit = 1;

  // these inherit from Object.prototype but are not plain for lodash: kept by reference
  const argumentsObject = (function getArguments(..._values: unknown[]) {
    // eslint-disable-next-line prefer-rest-params -- an arguments object is what is tested
    return arguments;
  })(1, { a: 2 });
  const tagged = { a: 1 };
  Object.defineProperty(tagged, Symbol.toStringTag, { value: 'Opaque' });

  // plain objects from another realm
  const crossRealm = runInNewContext('({ where: { a: [1, { b: 2 }] } })');

  return {
    where: { where: { [Op.or]: [{ a: 1 }, { b: { [Op.gt]: date } }], [Op.and]: [] }, model: User },
    include: { include: [{ model: User, as: 'x', where: { [Op.not]: { z: null } }, include: [] }] },
    expressions: {
      literal: sql.literal('NOW()'),
      col: sql.col('id'),
      where: sql.where(sql.col('id'), Op.eq, 1),
    },
    builtins: {
      date,
      buffer: Buffer.from('x'),
      map: new Map([[1, 2]]),
      set: new Set([1]),
      regexp: /x/,
    },
    functions: { withClone, withProps, arrow: () => 1, model: User, cloneReturnsUndefined },
    rootCloneReturnsUndefined: cloneReturnsUndefined,
    nullPrototype,
    nonEnumerable,
    cyclic,
    shared: { a: shared, b: shared, list: [shared] },
    sparse,
    regexpResult: /(a)(b)?/.exec('xab'),
    nested: [[[{ deep: [[[1]]] }]]],
    primitives: [1, 'a', true, null, undefined, 10n, Symbol.for('s')],
    inherited: { options: inherited },
    argumentsObject: { args: argumentsObject },
    tagged: { tagged },
    crossRealm,
  };
}

describe('cloneDeep', () => {
  for (const onlyPlain of [false, true]) {
    describe(`onlyPlain: ${onlyPlain}`, () => {
      for (const [name, value] of Object.entries(makeCases())) {
        it(`gives the same result as the lodash-based clone: ${name}`, () => {
          expectSameShape(lodashCloneDeep(value, onlyPlain), cloneDeep(value, onlyPlain));
        });
      }

      for (const value of [1, 'a', true, null, undefined, 10n]) {
        it(`returns primitive ${String(value)} as is`, () => {
          expect(cloneDeep(value, onlyPlain)).to.equal(value);
        });
      }
    });
  }

  it('copies arrays and plain objects, so mutating the clone leaves the source alone', () => {
    const source = { include: [{ where: { a: 1 }, attributes: ['a'] }], [Op.or]: [{ b: 1 }] };
    const clone = cloneDeep(source);

    clone.include[0].where.a = 2;
    clone.include[0].attributes.push('b');
    clone[Op.or].push({ b: 2 });

    expect(source).to.deep.equal({
      include: [{ where: { a: 1 }, attributes: ['a'] }],
      [Op.or]: [{ b: 1 }],
    });
    expect(clone.include).not.to.equal(source.include);
    expect(clone.include[0]).not.to.equal(source.include[0]);
  });

  it('keeps the prototype of a plain object, so inherited options stay visible', () => {
    const options = Object.create({ constructor: Object, where: { id: 1 } });
    options.limit = 1;
    const clone = cloneDeep(options);

    expect(clone).not.to.equal(options);
    expect(Object.getPrototypeOf(clone)).to.equal(Object.getPrototypeOf(options));
    expect(clone.where).to.deep.equal({ id: 1 });
    expect(clone.limit).to.equal(1);
  });

  it('keeps arguments objects and objects with a Symbol.toStringTag by reference, like lodash', () => {
    const args = (function getArguments(..._values: unknown[]) {
      // eslint-disable-next-line prefer-rest-params -- an arguments object is what is tested
      return arguments;
    })(1);
    const tagged = {};
    Object.defineProperty(tagged, Symbol.toStringTag, { value: 'Opaque' });
    const clone = cloneDeep({ args, tagged });

    expect(clone.args).to.equal(args);
    expect(clone.tagged).to.equal(tagged);
  });

  it('keeps operator symbols as keys', () => {
    const clone = cloneDeep({ where: { [Op.gt]: 1, [Op.lt]: 5 } });

    expect(Object.getOwnPropertySymbols(clone.where)).to.deep.equal([Op.gt, Op.lt]);
  });

  it('does not clone model classes, instances, dates and expressions', () => {
    const Project = sequelize.define('CloneDeepProject', {}, { timestamps: false });
    const date = new Date();
    const literal = sql.literal('1');
    const instance = Project.build({});
    const clone = cloneDeep({ model: Project, date, literal, instance });

    expect(clone.model).to.equal(Project);
    expect(clone.date).to.equal(date);
    expect(clone.instance).to.equal(instance);
    expect(clone.literal).to.equal(literal);
  });

  it('preserves cycles and shared references', () => {
    const shared = { x: 1 };
    const source: any = { a: shared, b: shared };
    source.self = source;

    const clone = cloneDeep(source);

    expect(clone.self).to.equal(clone);
    expect(clone.a).to.equal(clone.b);
    expect(clone.a).not.to.equal(shared);
  });

  it('handles deep nesting', () => {
    let deep: any = { leaf: true };
    for (let i = 0; i < 1000; i++) {
      deep = { next: deep, list: [i] };
    }

    let clone = cloneDeep(deep);
    for (let i = 0; i < 1000; i++) {
      clone = clone.next;
    }

    expect(clone).to.deep.equal({ leaf: true });
  });

  describe('prototype pollution', () => {
    afterEach(() => {
      // In case a test fails, do not leak the pollution into other tests.
      delete (Object.prototype as any).polluted;
    });

    it('copies an own "__proto__" key as data and does not change any prototype', () => {
      const source = JSON.parse(
        '{"__proto__": {"polluted": true}, "where": {"__proto__": {"polluted": true}}}',
      );
      const clone = cloneDeep(source);

      expect(({} as any).polluted).to.equal(undefined);
      expect(Object.getPrototypeOf(clone)).to.equal(Object.prototype);
      expect(Object.getPrototypeOf(clone.where)).to.equal(Object.prototype);
      expect(Object.hasOwn(clone, '__proto__')).to.equal(true);
      expect(Object.getOwnPropertyDescriptor(clone, '__proto__')!.value).to.deep.equal({
        polluted: true,
      });
      expect(clone.polluted).to.equal(undefined);
    });

    it('does not follow "constructor.prototype" keys', () => {
      const source = JSON.parse('{"constructor": {"prototype": {"polluted": true}}}');
      cloneDeep(source);

      expect(({} as any).polluted).to.equal(undefined);
    });

    it('gives the same "__proto__" result as lodash', () => {
      const source = JSON.parse('{"a": [{"__proto__": {"x": 1}}], "__proto__": [1]}');

      expectSameShape(lodashCloneDeep(source), cloneDeep(source));
    });
  });
});
