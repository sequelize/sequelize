import type { ReadonlyMapLike } from '@sequelize/utils';
import { SetView, combinedIterator, isPlainObject, map, pojo } from '@sequelize/utils';
import cloneDeepWith from 'lodash/cloneDeepWith.js';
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
export function mergeDefaults<T extends { [key: string]: any }>(a: T, b: Partial<T>): T {
  const target: { [key: string]: any } = a;

  for (const [key, sourceValue] of Object.entries(b)) {
    const targetValue = Object.hasOwn(target, key) ? target[key] : undefined;
    if (
      key === '__proto__' ||
      (targetValue !== undefined && (sourceValue === undefined || !isPlainObject(targetValue)))
    ) {
      continue;
    }

    if (isPlainObject(sourceValue)) {
      target[key] = mergeDefaults(targetValue ?? {}, sourceValue);
    } else {
      target[key] = Array.isArray(sourceValue) ? cloneDeep(sourceValue, true) : sourceValue;
    }
  }

  return a;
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
    for (const [key, value] of Object.entries(obj)) {
      if (value === undefined) {
        continue;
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
    }
  }

  return result;
}

export function cloneDeep<T>(obj: T, onlyPlain?: boolean): T {
  return cloneDeepWith(obj, elem => {
    // Do not try to customize cloning of arrays or POJOs
    if (Array.isArray(elem) || isPlainObject(elem)) {
      return;
    }

    // If we specified to clone only plain objects & arrays, we ignore everything else
    // In any case, don't clone stuff that's an object, but not a plain one - fx example sequelize models and instances
    if (onlyPlain || typeof elem === 'object') {
      return elem;
    }

    // Preserve special data-types like `fn` across clones
    if (elem && typeof elem.clone === 'function') {
      return elem.clone() ?? elem;
    }

    // Return other functions (such as model classes) by reference: lodash would turn a top-level function into a plain object
    if (typeof elem === 'function') {
      return elem;
    }
  });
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
    return value;
  }

  const flattenedObj = pojo<{ [key: string]: any }>();

  function flattenObject(obj: { [key: string]: any }, subPath?: string) {
    for (const key of Object.keys(obj)) {
      const pathToProperty = subPath ? `${subPath}.${key}` : key;
      if (typeof obj[key] === 'object' && obj[key] !== null) {
        flattenObject(obj[key], pathToProperty);
      } else {
        flattenedObj[pathToProperty] = obj[key];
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
        (value === objectPrototype[key] && !Object.hasOwn(objectIn, key))
      ) {
        objectIn[key] = source[key];
      }
    }
  }

  return objectIn;
}

type NoUndefinedField<T> = { [P in keyof T]: Exclude<T[P], null | undefined> };

type NoNullishField<T> = { [P in keyof T]: Exclude<T[P], null | undefined> };

function omitBy<T extends {}>(obj: T, shouldOmit: (value: unknown) => boolean): Partial<T> {
  const keys: PropertyKey[] = Object.getOwnPropertySymbols(obj);
  for (const key in obj) {
    if (key !== '__proto__') {
      keys.push(key);
    }
  }

  return Object.fromEntries(
    keys.map(key => [key, obj[key as keyof T]]).filter(([, value]) => !shouldOmit(value)),
  ) as Partial<T>;
}

export function removeUndefined<T extends {}>(val: T): NoUndefinedField<T> {
  return omitBy(val, value => value === undefined) as NoUndefinedField<T>;
}

export function removeNullish<T extends {}>(val: T): NoNullishField<T> {
  return omitBy(val, value => value == null) as NoNullishField<T>;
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
