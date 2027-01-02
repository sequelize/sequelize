/* eslint-disable no-await-in-loop */
import type { BelongsToAssociation, Model } from '@sequelize/core';

/**
 * Creates a target for each association and links it to the previous instance, starting with the given one.
 *
 * @param instance
 * @param associations
 * @param valuesByModel The values of the created instances, by model name.
 */
export async function createChain(
  instance: Model,
  associations: BelongsToAssociation[],
  valuesByModel: Record<string, Record<string, unknown>> = {},
): Promise<void> {
  let source = instance;
  for (const association of associations) {
    const target = await association.target.create(valuesByModel[association.target.name] ?? {});
    await association.set(source, target);
    source = target;
  }
}
