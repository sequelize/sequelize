import { isPlainObject } from '@sequelize/utils';
import { BaseSqlExpression } from '../expression-builders/base-sql-expression.js';
import type { ModelStatic } from '../model.js';
import { getOperators } from '../utils/where.js';

/**
 * How deep {@link describeValue} looks into a scope. This also protects it from circular references.
 */
const MAX_DEPTH = 10;

/**
 * How many items of an array (or bytes of a Buffer) {@link describeValue} looks at, to keep the keys of scopes with long values short.
 */
const MAX_ITEMS = 50;

/**
 * How many values {@link describeValue} looks at in total. An object that is used many times in a scope is described each time.
 */
const MAX_VALUES = 10_000;

const cleanupRegistry = new FinalizationRegistry<{
  variants: Map<string, Set<WeakRef<ModelStatic>>>;
  key: string;
  ref: WeakRef<ModelStatic>;
}>(({ variants, key, ref }) => {
  const refs = variants.get(key);
  refs?.delete(ref);
  if (refs?.size === 0) {
    variants.delete(key);
  }
});

/**
 * Stores the variants of a model (the ones created by `withScope`, `withSchema`, etc.) for as long as they are in use.
 *
 * Variants are grouped by key, because comparing a scope with the scope of every existing variant is slow
 * when a scope function is called with many different parameters, such as the ID of the current user.
 */
export class ModelVariantCache {
  readonly #variants = new Map<string, Set<WeakRef<ModelStatic>>>();

  /**
   * Returns the first variant that was added with this key, is still in use, and matches the predicate.
   *
   * @param key
   * @param predicate
   */
  findVariant(key: string, predicate: (variant: ModelStatic) => boolean): ModelStatic | undefined {
    const refs = this.#variants.get(key);
    if (refs) {
      for (const ref of refs) {
        const variant = ref.deref();
        if (variant && predicate(variant)) {
          return variant;
        }
      }
    }

    return undefined;
  }

  addVariant(key: string, variant: ModelStatic): void {
    const ref = new WeakRef(variant);

    let refs = this.#variants.get(key);
    if (!refs) {
      refs = new Set();
      this.#variants.set(key, refs);
    }

    refs.add(ref);
    cleanupRegistry.register(variant, { variants: this.#variants, key, ref });
  }
}

/**
 * Returns the key under which a variant is stored in {@link ModelVariantCache}.
 *
 * Variants that are different can have the same key, so the variants found with this key must still be compared.
 * Variants that are equal have the same key, except for a few unusual values that are equal according to lodash,
 * such as `1` and `new Number(1)`: these only cause the creation of an additional variant.
 *
 * @param schema
 * @param scopeNames
 * @param scope
 */
export function getModelVariantKey(schema: string, scopeNames: string[], scope: object): string {
  const budget = { values: MAX_VALUES };
  const description = describeValue(scope, 0, budget);

  // a partial description would depend on the order of the keys of an object
  return `${schema} ${scopeNames.join(',')} ${budget.values < 0 ? 'large' : description}`;
}

function describeValue(value: unknown, depth: number, budget: { values: number }): string {
  if (--budget.values < 0) {
    return '';
  }

  if (typeof value === 'function') {
    return 'function';
  }

  if (typeof value !== 'object' || value === null) {
    return `${typeof value} ${String(value)}`;
  }

  if (value instanceof Date) {
    return `date ${value.getTime()}`;
  }

  if (Buffer.isBuffer(value)) {
    return `buffer ${value.length} ${value.toString('hex', 0, MAX_ITEMS)}`;
  }

  if (depth < MAX_DEPTH) {
    if (Array.isArray(value)) {
      const items = value.slice(0, MAX_ITEMS).map(item => describeValue(item, depth + 1, budget));

      return `${value.length}[${items.join(',')}]`;
    }

    if (isPlainObject(value) || value instanceof BaseSqlExpression) {
      const entries: string[] = [];
      for (const key of [...Object.keys(value), ...getOperators(value)]) {
        entries.push(`${String(key)}:${describeValue((value as any)[key], depth + 1, budget)}`);
      }

      // the order of the keys of an object is not significant
      return `{${entries.sort().join(',')}}`;
    }
  }

  return 'object';
}
