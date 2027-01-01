import { pojo } from './pojo.js';
import { isAnyObject } from './predicates/is-any-object.js';

/**
 * This function is used to create a deep clone of plain values.
 * It can handle arrays, plain objects, and primitives.
 * Values that are referenced more than once, including by themselves, are cloned once.
 * For non-plain objects, it either transfers them as is or throws an error, based on the `transferUnclonables` flag.
 *
 * @param value The value to be cloned.
 * @param transferUnclonables A flag indicating whether to transfer unclonable values as is.
 *                            If false, the function will throw an error when encountering an unclonable value.
 * @returns The cloned value.
 * @throws Throws an error if the function encounters a non-plain object and `transferUnclonables` is false.
 */
export function cloneDeepPlainValues<T>(value: T, transferUnclonables?: boolean): T {
  return cloneValue(value, Boolean(transferUnclonables), new Map()) as T;
}

function cloneValue(
  value: unknown,
  transferUnclonables: boolean,
  clones: Map<object, object>,
): unknown {
  if (isAnyObject(value)) {
    const existingClone = clones.get(value);
    if (existingClone) {
      return existingClone;
    }

    if (Array.isArray(value)) {
      const out: unknown[] = [];
      out.length = value.length;
      clones.set(value, out);
      for (let index = 0; index < value.length; index++) {
        if (index in value) {
          out[index] = cloneValue(value[index], transferUnclonables, clones);
        }
      }

      return out;
    }

    const prototype = Object.getPrototypeOf(value);

    if (prototype !== null && prototype !== Object.prototype) {
      if (transferUnclonables) {
        return value;
      }

      throw new Error('This function can only clone plain objects, arrays and primitives');
    }

    const out = pojo<Record<string, unknown>>();
    clones.set(value, out);
    for (const [key, item] of Object.entries(value)) {
      out[key] = cloneValue(item, transferUnclonables, clones);
    }

    return out;
  }

  return value;
}
