import { isPlainObject } from './predicates/is-plain-object.js';

export function freezeDeep<T extends object>(obj: T): T {
  Object.freeze(obj);

  freezeDescendantsInternal(obj, new Set([obj]));

  return obj;
}

/**
 * Only freezes the descendants of an object, not the object itself.
 *
 * @param obj
 */
export function freezeDescendants<T extends object>(obj: T): T {
  freezeDescendantsInternal(obj, new Set([obj]));

  return obj;
}

function freezeDescendantsInternal(obj: object, seen: Set<object>): void {
  for (const descendant of Object.values(obj)) {
    if ((isPlainObject(descendant) || Array.isArray(descendant)) && !seen.has(descendant)) {
      seen.add(descendant);
      Object.freeze(descendant);
      freezeDescendantsInternal(descendant, seen);
    }
  }
}
