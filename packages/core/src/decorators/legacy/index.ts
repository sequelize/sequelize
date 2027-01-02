/**
 * This package exports all decorators that are available in Sequelize, built using the legacy stage-3 decorators proposal.
 *
 * All available decorators can be imported as follows:
 *
 * ```ts #decorators +imports
 * import { DataTypes, Model } from '@sequelize/core';
 * import { Attribute, NotNull } from '@sequelize/core/decorators-legacy';
 *
 * class User extends Model {
 *   @Attribute(DataTypes.STRING)
 *   @NotNull
 *   declare username: string;
 * }
 * ```
 *
 * @module decorators-legacy
 */

export { BelongsTo, BelongsToMany, HasMany, HasOne } from './associations.js';
export * from './attribute.js';
export * from './built-in-attributes.js';
export * from './encrypted-attribute.js';
export * from './model-hooks.js';
export * from './table.js';
export * from './validation.js';
