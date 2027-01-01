import { isPlainObject } from './predicates/is-plain-object.js';

export function freezeDeep<T extends object>(obj: T): T {
  return Object.freeze(freezeDescendants(obj));
}

/**
 * Only freezes the descendants of an object, not the object itself.
 *
 * @param obj
 */
export function freezeDescendants<T extends object>(obj: T): T {
  // values that are added to a Set while iterating over it are visited too
  const containers = new Set<object>([obj]);
  for (const container of containers) {
    if (container !== obj) {
      Object.freeze(container);
    }

    for (const value of Object.values(container)) {
      if (isPlainObject(value) || Array.isArray(value)) {
        containers.add(value);
      }
    }
  }

  return obj;
}
