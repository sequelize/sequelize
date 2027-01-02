import { DataTypes, Op, sql } from '@sequelize/core';
import { toDefaultValue } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/dialect.js';
import { mapFinderOptions } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/format.js';
import {
  cloneDeep,
  defaults,
  flattenObjectDeep,
  merge,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/object.js';
import { isWhereEmpty } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/query-builder-utils.js';
import {
  camelize,
  lowerFirst,
  pluralize,
  singularize,
  underscoredIf,
  upperFirst,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/string.js';
import { expect } from 'chai';
import { allowDeprecationsInSuite, sequelize } from '../../support.js';

const dialect = sequelize.dialect;

describe('Utils', () => {
  describe('upperFirst & lowerFirst', () => {
    for (const [lower, upper] of [
      ['belongsTo', 'BelongsTo'],
      ['éclair', 'Éclair'],
      ['𐐨x', '𐐀x'],
      ['_a', '_a'],
      ['', ''],
    ]) {
      it(`converts between ${JSON.stringify(lower)} and ${JSON.stringify(upper)}`, () => {
        expect(upperFirst(lower)).to.equal(upper);
        expect(lowerFirst(upper)).to.equal(lower);
      });
    }
  });

  describe('isWhereEmpty', () => {
    it('returns true for plain objects and arrays without conditions', () => {
      for (const where of [{}, Object.create(null), []]) {
        expect(isWhereEmpty(where)).to.equal(true);
      }
    });

    it('returns false for conditions', () => {
      for (const where of [{ a: 1 }, { [Op.or]: [] }, [{ a: 1 }], sql`1 = 1`]) {
        expect(isWhereEmpty(where)).to.equal(false);
      }
    });

    it('returns false for a Map or Set with entries, so they are not mistaken for an empty where', () => {
      for (const where of [new Map([['a', 1]]), new Set([1])]) {
        expect(isWhereEmpty(where)).to.equal(false);
      }
    });
  });

  describe('underscore', () => {
    describe('underscoredIf', () => {
      it('is defined', () => {
        expect(underscoredIf).to.be.ok;
      });

      it('underscores if second param is true', () => {
        expect(underscoredIf('fooBar', true)).to.equal('foo_bar');
      });

      it("doesn't underscore if second param is false", () => {
        expect(underscoredIf('fooBar', false)).to.equal('fooBar');
      });
    });
  });

  describe('camelize', () => {
    it('returns lower camel case', () => {
      expect(camelize('foo_bar')).to.equal('fooBar');
      expect(camelize('Foo-Bar')).to.equal('fooBar');
    });

    it('does not throw on a trailing separator', () => {
      expect(camelize('id_')).to.equal('id');
      expect(camelize('foo_bar-')).to.equal('fooBar');
      expect(camelize('foo__bar_')).to.equal('fooBar');
    });
  });

  describe('cloneDeep', () => {
    it('should clone objects', () => {
      const obj = { foo: 1 };

      const clone = cloneDeep(obj);
      expect(clone).to.deep.equal(obj);
      expect(clone).to.not.equal(obj);
    });

    it('should clone nested objects', () => {
      const obj = { foo: { bar: 1 } };

      const clone = cloneDeep(obj);
      expect(clone).to.deep.equal(obj);
      expect(clone).to.not.equal(obj);
    });

    it('clones sql expression builders', () => {
      const obj = [
        sql`literal test`,
        sql.where({ foo: 'bar' }),
        sql.col('foo'),
        sql.unquote('foo'),
        sql.cast('foo', 'bar'),
        sql.fn('foo', 'bar'),
        sql.attribute('foo'),
        sql.identifier('foo'),
        sql.jsonPath(sql.attribute('foo'), ['foo']),
        sql.list(['a', 'b']),
        sql.uuidV1,
        sql.uuidV4,
        sql.uuidV7,
        sql.random,
      ];

      const clone = cloneDeep(obj);
      expect(clone).to.deep.equal(obj);
      expect(clone).to.not.equal(obj);
    });

    it('should not call clone methods on plain objects', () => {
      expect(() => {
        cloneDeep({
          clone() {
            throw new Error('clone method called');
          },
        });
      }).to.not.throw();
    });

    it('should not call clone methods on arrays', () => {
      expect(() => {
        const arr: unknown[] = [];

        // @ts-expect-error -- type error normal, you're not supposed to add methods to array instances.
        arr.clone = function clone() {
          throw new Error('clone method called');
        };

        cloneDeep(arr);
      }).to.not.throw();
    });

    it('should return functions by reference', () => {
      function fn() {}

      expect(cloneDeep(fn)).to.equal(fn);
      expect(cloneDeep({ fn }).fn).to.equal(fn);
    });

    it('should return functions by reference if their clone method returns undefined', () => {
      function fn() {}

      fn.clone = function clone() {};

      expect(cloneDeep(fn)).to.equal(fn);
    });

    it('should use the clone method of functions', () => {
      function fn() {}

      function clonedFn() {}

      fn.clone = function clone() {
        return clonedFn;
      };

      expect(cloneDeep(fn)).to.equal(clonedFn);
    });
  });

  describe('inflection', () => {
    it('should pluralize/singularize words correctly', () => {
      expect(pluralize('buy')).to.equal('buys');
      expect(pluralize('holiday')).to.equal('holidays');
      expect(pluralize('days')).to.equal('days');
      expect(pluralize('status')).to.equal('statuses');

      expect(singularize('status')).to.equal('status');
    });
  });

  describe('flattenObjectDeep', () => {
    it('should return the value if it is not an object', () => {
      const value = 'non-object';
      const returnedValue = flattenObjectDeep(value);
      expect(returnedValue).to.equal(value);
    });

    it('should return correctly if values are null', () => {
      const value = {
        name: 'John',
        address: {
          street: 'Fake St. 123',
          city: null,
          coordinates: {
            longitude: 55.677_962_7,
            latitude: 12.596_431_3,
          },
        },
      };
      const returnedValue = flattenObjectDeep(value);
      expect(returnedValue).to.deep.equal({
        name: 'John',
        'address.street': 'Fake St. 123',
        'address.city': null,
        'address.coordinates.longitude': 55.677_962_7,
        'address.coordinates.latitude': 12.596_431_3,
      });
    });
  });

  describe('merge', () => {
    it('does not clone sequelize models', () => {
      const User = sequelize.define('user');
      const merged = merge({}, { include: [{ model: User }] });
      const merged2 = merge({}, { user: User });

      // @ts-expect-error -- TODO: merge's return type is bad, to improve
      expect(merged.include[0].model).to.equal(User);
      // @ts-expect-error -- see above
      expect(merged2.user).to.equal(User);
    });
  });

  describe('toDefaultValue', () => {
    allowDeprecationsInSuite(['SEQUELIZE0026']);

    it('return uuid v1', () => {
      expect(
        /^[\da-z-]{36}$/.test(
          toDefaultValue(new DataTypes.UUIDV1().toDialectDataType(dialect)) as string,
        ),
      ).to.equal(true);
    });
    it('return uuid v4', () => {
      expect(
        /^[\da-z-]{36}/.test(
          toDefaultValue(new DataTypes.UUIDV4().toDialectDataType(dialect)) as string,
        ),
      ).to.equal(true);
    });
    it('return now', () => {
      expect(
        Object.prototype.toString.call(
          toDefaultValue(new DataTypes.NOW().toDialectDataType(dialect)),
        ),
      ).to.equal('[object Date]');
    });
    it('return plain string', () => {
      expect(toDefaultValue('Test')).to.equal('Test');
    });
    it('return plain object', () => {
      expect(toDefaultValue({})).to.deep.equal({});
    });
  });

  describe('defaults', () => {
    it('defaults normal object', () => {
      expect(defaults({ a: 1, c: 3 }, { b: 2 }, { c: 4, d: 4 })).to.eql({
        a: 1,
        b: 2,
        c: 3,
        d: 4,
      });
    });

    it('defaults symbol keys', () => {
      expect(
        defaults(
          { a: 1, [Symbol.for('eq')]: 3 },
          { b: 2 },
          { [Symbol.for('eq')]: 4, [Symbol.for('ne')]: 4 },
        ),
      ).to.eql({
        a: 1,
        b: 2,
        [Symbol.for('eq')]: 3,
        [Symbol.for('ne')]: 4,
      });
    });
  });

  describe('mapFinderOptions', () => {
    it('virtual attribute dependencies', () => {
      const User = sequelize.define('User', {
        createdAt: {
          type: DataTypes.DATE,
          field: 'created_at',
        },
        active: {
          type: new DataTypes.VIRTUAL(DataTypes.BOOLEAN, ['createdAt']),
        },
      });

      expect(mapFinderOptions({ attributes: ['active'] }, User).attributes).to.eql([
        ['created_at', 'createdAt'],
      ]);
    });

    it('multiple calls', () => {
      const User = sequelize.define('User', {
        createdAt: {
          type: DataTypes.DATE,
          field: 'created_at',
        },
        active: {
          type: new DataTypes.VIRTUAL(DataTypes.BOOLEAN, ['createdAt']),
        },
      });

      expect(
        mapFinderOptions(
          // @ts-expect-error -- TODO: improve mapFinderOptions typing
          mapFinderOptions(
            {
              attributes: ['active'],
            },
            User,
          ),
          User,
        ).attributes,
      ).to.eql([['created_at', 'createdAt']]);
    });

    it('keeps the last of the attributes that have the same name', () => {
      const User = sequelize.define('User', {
        name: { type: DataTypes.STRING, columnName: 'user_name' },
        nickname: DataTypes.STRING,
        label: DataTypes.VIRTUAL(DataTypes.STRING),
      });

      expect(
        mapFinderOptions(
          {
            // @ts-expect-error -- TODO: improve mapFinderOptions typing
            attributes: ['name', 'nickname', ['nickname', 'name'], ['nickname', 'label'], 'label'],
          },
          User,
        ).attributes,
      ).to.eql([['nickname', 'name'], 'nickname', ['nickname', 'label']]);
    });
  });
});
