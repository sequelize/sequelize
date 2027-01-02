import { DataTypes, Op, sql } from '@sequelize/core';
import { cloneDeep } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/object.js';
import { expect } from 'chai';
import { runInNewContext } from 'node:vm';
import { beforeAll2, sequelize } from '../../support.js';

describe('cloneDeep', () => {
  // defined per run, not at file load: other unit test files reset the shared instance's models
  const vars = beforeAll2(() => {
    const User = sequelize.define(
      'CloneDeepUser',
      { name: DataTypes.STRING },
      { timestamps: false },
    );

    return { User };
  });

  describe('values that are returned as they are', () => {
    for (const value of [undefined, null, 0, 1.5, Number.NaN, '', 'a', true, false, 10n]) {
      it(`returns ${String(value)}`, () => {
        expect(Object.is(cloneDeep(value), value)).to.equal(true);
      });
    }

    it('returns a symbol', () => {
      const symbol = Symbol('a');

      expect(cloneDeep(symbol)).to.equal(symbol);
    });
  });

  describe('plain objects and arrays', () => {
    it('clones nested plain objects and arrays', () => {
      const original = { a: 1, b: { c: [1, { d: 'x' }], e: null }, f: [] };

      const clone = cloneDeep(original);

      expect(clone).to.deep.equal(original);
      expect(clone).not.to.equal(original);
      expect(clone.b).not.to.equal(original.b);
      expect(clone.b.c).not.to.equal(original.b.c);
      expect(clone.b.c[1]).not.to.equal(original.b.c[1]);
      expect(clone.f).not.to.equal(original.f);
    });

    it('does not change the original when the clone is changed', () => {
      const original = { where: { name: 'a' }, order: [['name', 'ASC']] };

      const clone = cloneDeep(original);
      clone.where.name = 'b';
      clone.order[0][1] = 'DESC';
      clone.order.push(['id', 'ASC']);

      expect(original).to.deep.equal({ where: { name: 'a' }, order: [['name', 'ASC']] });
    });

    it('clones a top-level array', () => {
      const original = [{ a: 1 }, [2]];

      const clone = cloneDeep(original);

      expect(clone).to.deep.equal(original);
      expect(clone[0]).not.to.equal(original[0]);
      expect(clone[1]).not.to.equal(original[1]);
    });

    it('copies the holes of a sparse array as undefined', () => {
      // eslint-disable-next-line no-sparse-arrays -- testing a sparse array
      const clone = cloneDeep([1, , 3]);

      expect(clone).to.deep.equal([1, undefined, 3]);
      expect(Object.hasOwn(clone, 1)).to.equal(true);
    });

    it('copies every element of an array whose iterator was overridden', () => {
      const original = [{ id: 1 }, { name: 'a' }];
      Object.defineProperty(original, Symbol.iterator, {
        value: function* onlyFirst() {
          yield original[0];
        },
      });

      const clone = cloneDeep({ where: original });

      expect(clone.where).to.deep.equal([{ id: 1 }, { name: 'a' }]);
      expect(clone.where[1]).not.to.equal(original[1]);
    });

    it('keeps the prototype of a plain object from another realm', () => {
      const original = runInNewContext('({ where: {} })');

      const clone = cloneDeep(original);

      expect(clone).not.to.equal(original);
      expect(clone.where).not.to.equal(original.where);
      expect(Object.getPrototypeOf(clone)).to.equal(Object.getPrototypeOf(original));
      expect(Object.getPrototypeOf(clone.where)).to.equal(Object.getPrototypeOf(original.where));
    });

    it('clones a plain object from another realm', () => {
      const original = runInNewContext('({ where: { name: "a" }, order: [["id", "ASC"]] })');

      const clone = cloneDeep(original);

      expect(clone).not.to.equal(original);
      expect(clone.where).not.to.equal(original.where);
      expect(clone.order).not.to.equal(original.order);
      expect(JSON.stringify(clone)).to.equal(JSON.stringify(original));

      // findAll writes into its copy, the caller's object stays as it was
      clone.transaction = 'set by findAll';
      expect(original.transaction).to.equal(undefined);
    });

    it('copies the enumerable symbol keys, such as operators', () => {
      const original = { where: { [Op.or]: [{ a: 1 }, { [Op.gt]: 2 }] } };

      const clone = cloneDeep(original);

      expect(clone).to.deep.equal(original);
      expect(clone.where[Op.or]).not.to.equal(original.where[Op.or]);
      expect(clone.where[Op.or][1]).not.to.equal(original.where[Op.or][1]);
    });

    it('skips non-enumerable keys', () => {
      const hidden = Symbol('hidden');
      const original = { visible: 1 };
      Object.defineProperty(original, 'secret', { value: 2, enumerable: false });
      Object.defineProperty(original, hidden, { value: 3, enumerable: false });

      const clone = cloneDeep(original);

      expect(Reflect.ownKeys(clone)).to.deep.equal(['visible']);
    });

    it('copies the value of a getter as a data property', () => {
      const original = {
        get value() {
          return 1;
        },
      };

      const clone = cloneDeep(original);

      expect(Object.getOwnPropertyDescriptor(clone, 'value')).to.deep.equal({
        value: 1,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    });

    it('clones a null-prototype object into a plain object', () => {
      const original = Object.assign(Object.create(null), { a: { b: 1 } });

      const clone = cloneDeep(original);

      expect(Object.getPrototypeOf(clone)).to.equal(Object.prototype);
      expect(clone).to.deep.equal({ a: { b: 1 } });
      expect(clone.a).not.to.equal(original.a);
    });

    it('keeps an object shared by two keys shared in the clone', () => {
      const shared = { a: 1 };
      const original = { first: shared, second: shared, list: [shared] };

      const clone = cloneDeep(original);

      expect(clone.first).not.to.equal(shared);
      expect(clone.second).to.equal(clone.first);
      expect(clone.list[0]).to.equal(clone.first);
    });

    it('keeps cycles, like the parent of an include', () => {
      const { User } = vars;
      const parent: Record<string, any> = { model: User, include: [] };
      const include = { as: 'tasks', parent };
      parent.include.push(include);

      const clone = cloneDeep(parent);

      expect(clone).not.to.equal(parent);
      expect(clone.include[0]).not.to.equal(include);
      expect(clone.include[0].parent).to.equal(clone);
      expect(clone.model).to.equal(User);
    });

    it('keeps an array that contains itself', () => {
      const original: unknown[] = [1];
      original.push(original);

      const clone = cloneDeep(original);

      expect(clone).not.to.equal(original);
      expect(clone[1]).to.equal(clone);
    });

    it('clones 1000 levels of nesting', () => {
      const original: Record<string, any> = {};
      let level = original;
      for (let i = 0; i < 1000; i++) {
        level.next = { i };
        level = level.next;
      }

      const clone = cloneDeep(original);

      let cloneLevel = clone;
      let originalLevel = original;
      for (let i = 0; i < 1000; i++) {
        cloneLevel = cloneLevel.next;
        originalLevel = originalLevel.next;
        expect(cloneLevel).not.to.equal(originalLevel);
      }

      expect(cloneLevel).to.deep.equal({ i: 999 });
    });

    it('clones a realistic findAll options object', () => {
      const { User } = vars;
      const literal = sql`NOW()`;
      const original = {
        where: {
          name: 'a',
          [Op.and]: [{ id: { [Op.gt]: 1 } }, sql.where(sql.col('id'), Op.ne, 2)],
        },
        attributes: ['id', ['name', 'alias'], [sql.fn('COUNT', sql.col('id')), 'count']],
        include: [{ model: User, as: 'friends', where: { name: { [Op.like]: 'a%' } } }],
        order: [[literal, 'DESC']],
        limit: 10,
        transaction: null,
        logging: false,
      };

      const clone = cloneDeep(original);

      expect(clone).to.deep.equal(original);
      expect(clone.where).not.to.equal(original.where);
      expect(clone.where[Op.and][1]).to.equal(original.where[Op.and][1]);
      expect(clone.attributes[2][0]).to.equal(original.attributes[2][0]);
      expect(clone.include[0]).not.to.equal(original.include[0]);
      expect(clone.include[0].model).to.equal(User);
      expect(clone.order[0][0]).to.equal(literal);
    });
  });

  describe('values that are kept by reference', () => {
    const cases: Record<string, () => object> = {
      'a model instance': () => vars.User.build({ name: 'a' }),
      'a data type': () => DataTypes.STRING(10),
      'a literal': () => sql`1`,
      'a function call': () => sql.fn('NOW'),
      'a Date': () => new Date(0),
      'a RegExp': () => /a/g,
      'a Map': () => new Map([['a', { b: 1 }]]),
      'a Set': () => new Set([{ a: 1 }]),
      'a Buffer': () => Buffer.from('a'),
      'a class instance': () =>
        new (class Point {
          x = 1;
        })(),
      'an object whose prototype is a plain object': () => Object.create({ inherited: 1 }),
      'an object whose prototype has no prototype': () =>
        Object.create(Object.assign(Object.create(null), { inherited: 1 })),
      'an instance of a class that extends null': () => {
        class NullRooted extends (null as any) {
          toJSON() {
            return { id: 1 };
          }
        }

        // a class that extends null cannot call super(), its instances are created from its prototype
        return Object.create(NullRooted.prototype);
      },
      'an object whose prototype has a fake Object constructor': () => {
        const proto = Object.create(null);
        proto.constructor = function Object() {};

        return Object.create(proto);
      },
    };

    for (const [name, create] of Object.entries(cases)) {
      it(`keeps ${name}, at the top level and nested`, () => {
        const value = create();

        expect(cloneDeep(value)).to.equal(value);
        expect(cloneDeep({ nested: [value] }).nested[0]).to.equal(value);
      });
    }

    it('does not call the clone method of a non-plain object', () => {
      const value = new (class WithClone {
        clone() {
          throw new Error('clone called');
        }
      })();

      expect(cloneDeep({ value }).value).to.equal(value);
    });
  });

  describe('functions', () => {
    it('keeps a model class, at the top level and nested', () => {
      const { User } = vars;
      expect(cloneDeep(User)).to.equal(User);
      expect(cloneDeep({ references: { model: User } }).references.model).to.equal(User);
    });

    it('uses the clone method of a function', () => {
      function cloned() {}

      function fn() {}

      fn.clone = () => cloned;

      expect(cloneDeep(fn)).to.equal(cloned);
      expect(cloneDeep({ fn }).fn).to.equal(cloned);
    });

    it('keeps the function when its clone method returns undefined', () => {
      function fn() {}

      fn.clone = () => undefined;

      expect(cloneDeep(fn)).to.equal(fn);
    });

    it('keeps the function without calling clone when onlyPlain is set', () => {
      function fn() {}

      fn.clone = () => {
        throw new Error('clone called');
      };

      expect(cloneDeep(fn, true)).to.equal(fn);
      expect(cloneDeep({ fn }, true).fn).to.equal(fn);
    });

    it('still clones plain objects and arrays when onlyPlain is set', () => {
      const original = { a: [{ b: 1 }] };

      const clone = cloneDeep(original, true);

      expect(clone).to.deep.equal(original);
      expect(clone.a[0]).not.to.equal(original.a[0]);
    });
  });

  describe('prototype pollution', () => {
    afterEach(() => {
      // in case a test failed half way
      delete (Object.prototype as any).polluted;
    });

    it('keeps an own "__proto__" key as an own key, without changing the prototype', () => {
      const original = JSON.parse('{"__proto__": {"polluted": true}, "a": 1}');

      const clone = cloneDeep(original);

      expect(Object.getPrototypeOf(clone)).to.equal(Object.prototype);
      expect(Object.hasOwn(clone, '__proto__')).to.equal(true);
      expect(Object.getOwnPropertyDescriptor(clone, '__proto__')!.value).to.deep.equal({
        polluted: true,
      });
      expect(Object.getOwnPropertyDescriptor(clone, '__proto__')!.value).not.to.equal(
        Object.getOwnPropertyDescriptor(original, '__proto__')!.value,
      );
      expect(clone.polluted).to.equal(undefined);
      expect(({} as any).polluted).to.equal(undefined);
    });

    it('does the same for a nested "__proto__" key', () => {
      const original = JSON.parse('{"where": {"__proto__": {"polluted": true}}}');

      const clone = cloneDeep(original);

      expect(Object.getPrototypeOf(clone.where)).to.equal(Object.prototype);
      expect(Object.hasOwn(clone.where, '__proto__')).to.equal(true);
      expect(({} as any).polluted).to.equal(undefined);
    });

    it('does not write through "constructor" and "prototype" keys', () => {
      const original = JSON.parse('{"constructor": {"prototype": {"polluted": true}}}');

      const clone = cloneDeep(original);

      expect(clone).to.deep.equal({ constructor: { prototype: { polluted: true } } });
      expect(({} as any).polluted).to.equal(undefined);
      expect((Object.prototype as any).polluted).to.equal(undefined);
    });
  });
});
