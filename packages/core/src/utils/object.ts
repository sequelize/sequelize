import type { ReadonlyMapLike } from '@sequelize/utils';
import { SetView, combinedIterator, map, pojo } from '@sequelize/utils';
// @ts-expect-error -- lodash/_baseIsNative is not recognized as a separate module for @types/lodash
import baseIsNative from 'lodash/_baseIsNative';
import forOwn from 'lodash/forOwn';
import getValue from 'lodash/get';
import isEqual from 'lodash/isEqual';
import isFunction from 'lodash/isFunction';
import isPlainObject from 'lodash/isPlainObject';
import isUndefined from 'lodash/isUndefined.js';
import mergeWith from 'lodash/mergeWith';
import omitBy from 'lodash/omitBy.js';
import { getComplexKeys } from './where.js';

export const EMPTY_SET = new SetView<never>(new Set());

/**
 * Deeply merges object `b` into `a`.
 * Mutates `a`.
 *
 * Same concept as _.merge, but doesn't overwrite properties that have already been assigned.
 *
 * @param a
 * @param b
 */
export function mergeDefaults<T>(a: T, b: Partial<T>): T {
  return mergeWith(a, b, (objectValue, sourceValue) => {
    // If it's an object, let _ handle it this time, we will be called again for each property
    if (!isPlainObject(objectValue) && objectValue !== undefined) {
      // _.isNative includes a check for core-js and throws an error if present.
      // Depending on _baseIsNative bypasses the core-js check.
      if (isFunction(objectValue) && baseIsNative(objectValue)) {
        return sourceValue || objectValue;
      }

      return objectValue;
    }

    // eslint-disable-next-line no-useless-return -- lodash actually wants us to return `undefined` to fallback to the default customizer.
    return;
  });
}

/**
 * An alternative to _.merge, which doesn't clone its arguments.
 *
 * Does not mutate parameters.
 *
 * Cloning is a bad idea because options arguments may contain references to sequelize
 * models - which again reference database libs which don't like to be cloned (in particular pg-native)
 *
 * @param args
 */
export function merge(...args: object[]): object {
  const result = pojo<{ [key: string]: any }>();

  for (const obj of args) {
    forOwn(obj, (value, key) => {
      if (value === undefined) {
        return;
      }

      if (!result[key]) {
        result[key] = value;
      } else if (isPlainObject(value) && isPlainObject(result[key])) {
        result[key] = merge(result[key], value);
      } else if (Array.isArray(value) && Array.isArray(result[key])) {
        result[key] = [...value, ...result[key]];
      } else {
        result[key] = value;
      }
    });
  }

  return result;
}

/**
 * Deep-clones arrays and plain objects (own enumerable string and symbol keys, such as operators).
 * Any other object (model instances, SQL expressions, dates, data types…) is kept by reference, and so are
 * functions (model classes), except that a function with a `clone` method is cloned with it unless `onlyPlain` is set.
 *
 * It runs on the options of every finder call, so it only handles what Sequelize passes to it.
 * Shared references and cycles (include trees point back to their parent) are kept.
 *
 * @param obj
 * @param onlyPlain
 */
export function cloneDeep<T>(obj: T, onlyPlain?: boolean): T {
  return cloneValue(obj, onlyPlain === true, new Map()) as T;
}

function cloneValue(value: unknown, onlyPlain: boolean, seen: Map<object, unknown>): unknown {
  if (typeof value === 'function') {
    const clone: unknown = onlyPlain ? undefined : (value as { clone?: unknown }).clone;
    if (typeof clone === 'function') {
      return clone.call(value) ?? value;
    }

    return value;
  }

  if (value === null || typeof value !== 'object') {
    return value;
  }

  const existing = seen.get(value);
  if (existing !== undefined) {
    return existing;
  }

  if (Array.isArray(value)) {
    const length = value.length;
    const result: unknown[] = [];
    seen.set(value, result);
    // By index, not with the iterator: an overridden Symbol.iterator must not drop elements (where conditions)
    // from the copy. A hole in a sparse array becomes undefined.
    for (let i = 0; i < length; i++) {
      result.push(cloneValue(value[i], onlyPlain, seen));
    }

    return result;
  }

  const prototype: object | null = Object.getPrototypeOf(value);
  if (!isPlainObjectPrototype(prototype)) {
    return value;
  }

  // An object from another realm keeps that realm's prototype: the "where" validation rejects such objects,
  // and an empty one must not turn into a valid filter that matches every row.
  const result: Record<PropertyKey, unknown> =
    prototype === null || prototype === Object.prototype ? {} : Object.create(prototype);
  seen.set(value, result);
  for (const key of Object.keys(value)) {
    const cloned = cloneValue((value as Record<string, unknown>)[key], onlyPlain, seen);
    if (key === '__proto__') {
      // an own "__proto__" key (from JSON.parse for instance) stays an own key, it must not set the prototype
      Object.defineProperty(result, key, {
        configurable: true,
        enumerable: true,
        value: cloned,
        writable: true,
      });
    } else {
      result[key] = cloned;
    }
  }

  for (const symbol of Object.getOwnPropertySymbols(value)) {
    if (Object.prototype.propertyIsEnumerable.call(value, symbol)) {
      result[symbol] = cloneValue((value as Record<symbol, unknown>)[symbol], onlyPlain, seen);
    }
  }

  return result;
}

const objectConstructorSource = Function.prototype.toString.call(Object);

/**
 * Whether an object with this prototype is a plain object: no prototype, or an Object.prototype,
 * this realm's or another realm's (vm). A class whose prototype chain ends right away (`extends null`) is not plain.
 *
 * @param proto
 */
function isPlainObjectPrototype(proto: object | null): boolean {
  if (proto === null || proto === Object.prototype) {
    return true;
  }

  if (Object.getPrototypeOf(proto) !== null) {
    return false;
  }

  // another realm's Object.prototype: its constructor is that realm's native Object function
  const constructor: unknown = Object.getOwnPropertyDescriptor(proto, 'constructor')?.value;

  return (
    typeof constructor === 'function' &&
    Function.prototype.toString.call(constructor) === objectConstructorSource
  );
}

/**
 * Receives a tree-like object and returns a plain object which depth is 1.
 *
 * - Input:
 *
 *  {
 *    name: 'John',
 *    address: {
 *      street: 'Fake St. 123',
 *      coordinates: {
 *        longitude: 55.6779627,
 *        latitude: 12.5964313
 *      }
 *    }
 *  }
 *
 * - Output:
 *
 *  {
 *    name: 'John',
 *    address.street: 'Fake St. 123',
 *    address.coordinates.latitude: 55.6779627,
 *    address.coordinates.longitude: 12.5964313
 *  }
 *
 * @param value an Object
 * @returns a flattened object
 * @private
 */
export function flattenObjectDeep<T extends {}>(value: T): T extends object ? Flatten<T> : T {
  if (!isPlainObject(value)) {
    // TypeScript doesn't know T is an object due to isPlainObject's typings. Cast to any.
    return value as any;
  }

  const flattenedObj = pojo<{ [key: string]: any }>();

  function flattenObject(obj: { [key: string]: any }, subPath?: string) {
    for (const key of Object.keys(obj)) {
      const pathToProperty = subPath ? `${subPath}.${key}` : key;
      if (typeof obj[key] === 'object' && obj[key] !== null) {
        flattenObject(obj[key], pathToProperty);
      } else {
        flattenedObj[pathToProperty] = getValue(obj, key);
      }
    }

    return flattenedObj;
  }

  return flattenObject(value) as any;
}

// taken from
// https://stackoverflow.com/questions/66614528/flatten-object-with-custom-keys-in-typescript
// because this is typescript black magic
type Flatten<T extends object> = object extends T
  ? object
  : {
        [K in keyof T]-?: (
          x: NonNullable<T[K]> extends infer V
            ? V extends object
              ? V extends readonly any[]
                ? Pick<T, K>
                : Flatten<V> extends infer FV
                  ? {
                      [
                        P in keyof FV as `${Extract<K, string | number>}.${Extract<P, string | number>}`
                      ]: FV[P];
                    }
                  : never
              : Pick<T, K>
            : never,
        ) => void;
      } extends Record<keyof T, (y: infer O) => void>
    ? O extends unknown
      ? { [K in keyof O]: O[K] }
      : never
    : never;

/**
 * Assigns own and inherited enumerable string and symbol keyed properties of source
 * objects to the destination object.
 *
 * https://lodash.com/docs/4.17.4#defaults
 *
 * **Note:** This method mutates `object`.
 *
 * @param objectIn The destination object.
 * @param sources The source objects.
 * @returns Returns `object`.
 * @private
 */
export function defaults(
  objectIn: { [key: PropertyKey]: any },
  ...sources: Array<{ [key: PropertyKey]: any }>
): object {
  for (const source of sources) {
    if (!source) {
      continue;
    }

    for (const key of getComplexKeys(source)) {
      const value = objectIn[key];
      const objectPrototype: { [key: PropertyKey]: any } = Object.prototype;

      if (
        value === undefined ||
        (isEqual(value, objectPrototype[key]) && !Object.hasOwn(objectIn, key))
      ) {
        objectIn[key] = source[key];
      }
    }
  }

  return objectIn;
}

type NoUndefinedField<T> = { [P in keyof T]: Exclude<T[P], null | undefined> };

type NoNullishField<T> = { [P in keyof T]: Exclude<T[P], null | undefined> };

export function removeUndefined<T extends {}>(val: T): NoUndefinedField<T> {
  return omitBy(val, isUndefined) as NoUndefinedField<T>;
}

export function removeNullish<T extends {}>(val: T): NoNullishField<T> {
  return omitBy(val, v => v == null) as NoNullishField<T>;
}

export function getObjectFromMap<K extends PropertyKey, V>(
  aMap: Map<K, V> | ReadonlyMapLike<K, V>,
): Record<K, V> {
  const record = pojo<Record<K, V>>();

  for (const key of aMap.keys()) {
    record[key] = aMap.get(key)!;
  }

  return record;
}

/**
 * Returns all own keys of an object, including non-enumerable ones and symbols.
 *
 * @param object
 */
export function getAllOwnKeys(object: object): IterableIterator<string | symbol> {
  return combinedIterator<string | symbol>(
    Object.getOwnPropertySymbols(object),
    Object.getOwnPropertyNames(object),
  );
}

/**
 * Returns all own entries of an object, including non-enumerable ones and symbols.
 *
 * @param obj
 */
export function getAllOwnEntries<T>(obj: {
  [s: PropertyKey]: T;
}): IterableIterator<[key: string | symbol, value: T]>;
export function getAllOwnEntries(
  obj: object,
): IterableIterator<[key: string | symbol, value: unknown]>;
export function getAllOwnEntries(
  obj: object,
): IterableIterator<[key: string | symbol, value: unknown]> {
  // @ts-expect-error -- obj[key] is implicitly any
  return map(getAllOwnKeys(obj), key => [key, obj[key]]);
}

export function untypedMultiSplitObject<T extends Record<string, any>>(
  obj: T,
  groups: Record<string, readonly string[]>,
): [groups: Record<string, Record<string, unknown>>, unseenKeys: Set<string>] {
  const outputGroups: Record<string, Record<string, unknown>> = pojo();
  const unseenKeys = new Set<string>(Object.keys(obj));

  for (const groupName of Object.keys(groups)) {
    const groupKeys = groups[groupName];

    const groupValues: any = pojo();
    outputGroups[groupName] = groupValues;

    for (const key of groupKeys) {
      if (obj[key] === undefined) {
        continue;
      }

      groupValues[key] = obj[key];
      unseenKeys.delete(key);
    }
  }

  return [outputGroups, unseenKeys];
}
