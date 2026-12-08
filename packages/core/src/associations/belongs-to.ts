import type { MapView } from '@sequelize/utils';
import isEmpty from 'lodash/isEmpty.js';
import isEqual from 'lodash/isEqual';
import isObject from 'lodash/isObject.js';
import upperFirst from 'lodash/upperFirst';
import assert from 'node:assert';
import { cloneDataType } from '../abstract-dialect/data-types-utils.js';
import { AssociationError } from '../errors';
import type {
  AttributeNames,
  AttributeReferencesOptions,
  Attributes,
  CreateOptions,
  CreationAttributes,
  FindOptions,
  Model,
  ModelStatic,
  NormalizedAttributeOptions,
  SaveOptions,
} from '../model';
import { normalizeReference } from '../model-definition.js';
import { Op } from '../operators';
import { getColumnName } from '../utils/format.js';
import { isSameInitialModel } from '../utils/model-utils.js';
import { cloneDeep, removeUndefined } from '../utils/object.js';
import { camelize } from '../utils/string.js';
import type { AssociationOptions, Key, SingleAssociationAccessors } from './base';
import { Association } from './base';
import { HasManyAssociation } from './has-many.js';
import { HasOneAssociation } from './has-one.js';
import type { NormalizeBaseAssociationOptions } from './helpers';
import { defineAssociation, mixinMethods, normalizeBaseAssociationOptions } from './helpers';

/**
 * One-to-one association
 * See {@link Model.belongsTo}
 *
 * This is almost the same as {@link HasOneAssociation}, but the foreign key will be defined on the source model.
 *
 * In the API reference below, add the name of the association to the method, e.g. for `User.belongsTo(Project)` the getter will be `user.getProject()`.
 *
 * @template S The model on which {@link Model.belongsTo} has been called, on which the association methods, as well as the foreign key attribute, will be added.
 * @template T The model passed to {@link Model.belongsTo}.
 * @template SourceKey The name of the Foreign Key attribute on the Source model.
 * @template TargetKey The name of the attribute that the foreign key in the source model will reference, typically the Primary Key.
 */
// Note: this class is named BelongsToAssociation instead of BelongsTo to prevent naming conflicts with the BelongsTo decorator
export class BelongsToAssociation<
  S extends Model = Model,
  T extends Model = Model,
  SourceKey extends AttributeNames<S> = AttributeNames<S>,
  TargetKey extends AttributeNames<T> = AttributeNames<T>,
> extends Association<S, T, SourceKey, NormalizedBelongsToOptions<SourceKey, TargetKey>> {
  readonly #foreignKey: SourceKey;

  readonly accessors: SingleAssociationAccessors;

  /**
   * The attribute name of the identifier
   *
   * @deprecated use {@link foreignKey} instead
   */
  get identifier(): string {
    return this.foreignKey;
  }

  get foreignKey(): SourceKey {
    return this.#foreignKey;
  }

  foreignKeys: Array<Key<SourceKey, TargetKey>> = [];

  /**
   * The column name of the foreign key
   */
  // TODO: rename to foreignKeyColumnName
  identifierField: string;

  /**
   * The name of the attribute the foreign key points to.
   * In belongsTo, this key is on the Target Model, instead of the Source Model  (unlike {@link HasOneAssociation.sourceKey}).
   * The {@link Association.foreignKey} is on the Source Model.
   */
  targetKey: TargetKey;

  /**
   * The names of the attributes the foreign key points to.
   * In belongsTo, these keys is on the Target Model, instead of the Source Model
   * The {@link Association.foreignKeys} is on the Source Model.
   */
  targetKeys: TargetKey[] = [];

  targetKeyIsPrimary(targetKey: TargetKey): boolean {
    return this.target.modelDefinition.primaryKeysAttributeNames.has(targetKey);
  }

  /**
   * The column name of the target key
   *
   * @param targetKey
   */
  targetKeyField(targetKey: TargetKey): string {
    return getColumnName(this.target.modelDefinition.attributes.get(targetKey)!);
  }

  readonly isCompositeKey: boolean = false;

  /**
   * @deprecated use {@link BelongsToAssociation.targetKey}
   */
  get targetIdentifier(): string {
    return this.targetKey;
  }

  inverse: Association | undefined;

  constructor(
    secret: symbol,
    source: ModelStatic<S>,
    target: ModelStatic<T>,
    options: NormalizedBelongsToOptions<SourceKey, TargetKey>,
    parent?: Association,
  ) {
    const isForeignKeysValid =
      Array.isArray(options.foreignKey.keys) &&
      options.foreignKey.keys.length > 0 &&
      options.foreignKey.keys.every(fk => !isEmpty(fk));

    let targetKeys;
    if (isForeignKeysValid) {
      targetKeys = (
        options.foreignKey.keys as Array<{ sourceKey: SourceKey; targetKey: TargetKey }>
      ).map(fk => fk.targetKey);
    } else {
      targetKeys = options?.targetKey
        ? [options.targetKey]
        : target.modelDefinition.primaryKeysAttributeNames;
    }

    const targetAttributes = target.modelDefinition.attributes;
    targetKeys = Array.isArray(targetKeys)
      ? targetKeys
      : [...targetKeys].map(key => key as TargetKey);

    for (const key of targetKeys) {
      if (!targetAttributes.has(key)) {
        throw new Error(
          `Unknown attribute "${key}" passed as targetKey, define this attribute on model "${target.name}" first`,
        );
      }
    }

    if ('keyType' in options) {
      throw new TypeError(
        'Option "keyType" has been removed from the BelongsTo\'s options. Set "foreignKey.type" instead.',
      );
    }

    super(secret, source, target, options, parent);

    this.targetKeys = targetKeys;
    this.isCompositeKey = this.targetKeys.length > 1;
    const shouldHashPrimaryKey = this.shouldHashPrimaryKey(targetAttributes);

    if (
      !isEmpty(options.foreignKey.keys) &&
      isEmpty(options.foreignKey.name) &&
      !shouldHashPrimaryKey
    ) {
      // Composite key flow
      // TODO: fix this
      this.targetKey = null as any;
      this.#foreignKey = null as any;
      this.identifierField = null as any;

      const foreignKeyAttributeOptions = options.foreignKey;
      this.foreignKeys = foreignKeyAttributeOptions.keys as Array<Key<SourceKey, TargetKey>>;

      for (const { sourceKey, targetKey } of this.foreignKeys) {
        const targetColumn = targetAttributes.get(targetKey)!;
        const newForeignKeyAttribute: any = removeUndefined({
          type: cloneDataType(targetColumn.type),
          name: sourceKey,
          allowNull: foreignKeyAttributeOptions?.allowNull,
        });
        this.source.mergeAttributesDefault({
          [sourceKey]: newForeignKeyAttribute,
        });
      }
    } else {
      const [targetKey] = this.targetKeys;
      this.targetKey = targetKey;

      // For Db2 server, a reference column of a FOREIGN KEY must be unique
      // else, server throws SQL0573N error. Hence, setting it here explicitly
      // for non primary columns.
      if (
        target.sequelize.dialect.name === 'db2' &&
        targetAttributes.get(this.targetKey)!.primaryKey !== true
      ) {
        // TODO: throw instead
        this.target.modelDefinition.rawAttributes[this.targetKey].unique = true;
      }

      let foreignKey: string | undefined;
      let foreignKeyAttributeOptions;
      if (isObject(this.options?.foreignKey)) {
        // lodash has poor typings
        assert(typeof this.options?.foreignKey === 'object');

        foreignKeyAttributeOptions = this.options.foreignKey;
        foreignKey = this.options.foreignKey.name || this.options.foreignKey.fieldName;
      } else if (this.options?.foreignKey) {
        foreignKey = this.options.foreignKey;
      }

      if (!foreignKey) {
        foreignKey = this.inferForeignKey();
      }

      this.#foreignKey = foreignKey as SourceKey;

      const targetAttribute = targetAttributes.get(this.targetKey)!;

      const existingForeignKey = source.modelDefinition.rawAttributes[this.foreignKey];
      const newForeignKeyAttribute = removeUndefined({
        type: cloneDataType(targetAttribute.type),
        ...foreignKeyAttributeOptions,
        allowNull: existingForeignKey?.allowNull ?? foreignKeyAttributeOptions?.allowNull,
      });

      // FK constraints are opt-in: users must either set `foreignKeyConstraints`
      // on the association, or request an `onDelete` or `onUpdate` behavior
      if (options.foreignKeyConstraints !== false) {
        const existingReference = existingForeignKey?.references
          ? ((normalizeReference(existingForeignKey.references) ??
              existingForeignKey.references) as AttributeReferencesOptions)
          : undefined;

        const queryGenerator = this.source.sequelize.queryGenerator;

        const existingReferencedTable = existingReference?.table
          ? queryGenerator.extractTableDetails(existingReference.table)
          : undefined;

        const newReferencedTable = queryGenerator.extractTableDetails(this.target);

        const newReference: AttributeReferencesOptions = {};
        if (existingReferencedTable) {
          if (!isEqual(existingReferencedTable, newReferencedTable)) {
            throw new Error(
              `Foreign key ${this.foreignKey} on ${this.source.name} already references ${queryGenerator.quoteTable(existingReferencedTable)}, but this association needs to make it reference ${queryGenerator.quoteTable(newReferencedTable)} instead.`,
            );
          }
        } else {
          newReference.table = newReferencedTable;
        }

        if (
          existingReference?.key &&
          existingReference.key !== this.targetKeyField(this.targetKey)
        ) {
          throw new Error(
            `Foreign key ${this.foreignKey} on ${this.source.name} already references column ${existingReference.key}, but this association needs to make it reference ${this.targetKeyField} instead.`,
          );
        }

        newReference.key = this.targetKeyField(this.targetKey);

        newForeignKeyAttribute.references = newReference;
        newForeignKeyAttribute.onDelete ??=
          newForeignKeyAttribute.allowNull !== false ? 'SET NULL' : 'CASCADE';
        newForeignKeyAttribute.onUpdate ??= newForeignKeyAttribute.onUpdate ?? 'CASCADE';
      }

      this.source.mergeAttributesDefault({
        [this.foreignKey]: newForeignKeyAttribute,
      });

      this.identifierField = getColumnName(this.source.getAttributes()[this.foreignKey]);
    }

    // Get singular name, trying to uppercase the first letter, unless the model forbids it
    const singular = upperFirst(this.options.name.singular);

    this.accessors = {
      get: `get${singular}`,
      set: `set${singular}`,
      create: `create${singular}`,
    };

    this.#mixin(source.prototype);

    if (options.inverse) {
      const passDown = removeUndefined({
        ...options,
        as: options.inverse.as,
        scope: options.inverse?.scope,
        sourceKey: options.targetKey,
        inverse: undefined,
      });

      delete passDown.targetKey;

      switch (options.inverse.type) {
        case 'hasMany':
          HasManyAssociation.associate(secret, target, source, passDown, this, this);
          break;

        case 'hasOne':
          HasOneAssociation.associate(secret, target, source, passDown, this, this);
          break;

        default:
          throw new Error(
            `Invalid option received for "inverse.type": ${options.inverse.type} is not recognised. Expected "hasMany" or "hasOne"`,
          );
      }
    }
  }

  /**
   * Edge case for hashing binary composite key for backwards compatibility (?)
   * unclear if this only happens with 2 but tests are written for 2, but it was probably written
   * that way to hack / 'support' composite primary keys for some scenarios like
   * packages/core/test/unit/dialects/abstract/query.test.js:147
   *
   * @param targetAttributes
   * @protected
   */
  protected shouldHashPrimaryKey(
    targetAttributes: MapView<string, NormalizedAttributeOptions<Model<any, any>>>,
  ): Boolean {
    const primaryKeyAttributes = [];
    for (const attributes of targetAttributes.values()) {
      if (attributes.primaryKey) {
        primaryKeyAttributes.push(attributes);
      }
    }

    return (
      primaryKeyAttributes.length === 2 &&
      primaryKeyAttributes.some(attr => attr.type === 'BINARY(16)')
    );
  }

  static associate<
    S extends Model,
    T extends Model,
    SourceKey extends AttributeNames<S>,
    TargetKey extends AttributeNames<T>,
  >(
    secret: symbol,
    source: ModelStatic<S>,
    target: ModelStatic<T>,
    options: BelongsToOptions<SourceKey, TargetKey> = {},
    parent?: Association<any>,
  ): BelongsToAssociation<S, T, SourceKey, TargetKey> {
    return defineAssociation<
      BelongsToAssociation<S, T, SourceKey, TargetKey>,
      BelongsToOptions<SourceKey, TargetKey>,
      NormalizedBelongsToOptions<SourceKey, TargetKey>
    >(
      BelongsToAssociation,
      source,
      target,
      options,
      parent,
      normalizeBaseAssociationOptions,
      normalizedOptions => {
        // self-associations must always set their 'as' parameter
        if (
          isSameInitialModel(source, target) &&
          options.inverse &&
          // use 'options' because this will always be set in 'newOptions'
          (!options.as || !options.inverse.as || options.as === options.inverse.as)
        ) {
          throw new AssociationError(
            `Both options "as" and "inverse.as" must be defined for belongsTo self-associations, and their value must be different, if you specify the 'inverse' option.`,
          );
        }

        return new BelongsToAssociation(secret, source, target, normalizedOptions, parent);
      },
    );
  }

  #mixin(modelPrototype: Model): void {
    mixinMethods(this, modelPrototype, ['get', 'set', 'create']);
  }

  protected inferForeignKey(): string {
    const associationName = this.options.name.singular;
    if (!associationName) {
      throw new Error('Sanity check: Could not guess the name of the association');
    }

    return camelize(`${associationName}_${this.targetKey}`);
  }

  /**
   * Get the associated instance.
   *
   * See {@link BelongsToGetAssociationMixinOptions} for a full explanation of options.
   * This method is mixed-in the source model prototype. See {@link BelongsToGetAssociationMixin}.
   *
   * @param instances source instances
   * @param options find options
   */
  async get(instances: S, options?: BelongsToGetAssociationMixinOptions<T>): Promise<T | null>;
  async get(
    instances: S[],
    options?: BelongsToGetAssociationMixinOptions<T>,
  ): Promise<Map<any, T | null>>;
  async get(
    instances: S | S[],
    options?: BelongsToGetAssociationMixinOptions<T>,
  ): Promise<Map<any, T | null> | T | null> {
    options = cloneDeep(options) ?? {};

    let Target = this.target;
    if (options.scope != null) {
      if (!options.scope) {
        Target = Target.withoutScope();
      } else if (options.scope !== true) {
        // 'true' means default scope. Which is the same as not doing anything.
        Target = Target.withScope(options.scope);
      }
    }

    if (options.schema != null) {
      Target = Target.withSchema({
        schema: options.schema,
        schemaDelimiter: options.schemaDelimiter,
      });
    }

    let isManyMode = true;
    if (!Array.isArray(instances)) {
      isManyMode = false;
      instances = [instances];
    }

    // TODO: the scope is ignored
    const where = Object.create(null);

    if (instances.length > 1) {
      if (this.isCompositeKey) {
        // match the key tuple of each instance, and only fetch entities that actually have all of the foreign keys set
        where[Op.or] = instances
          .filter(instance => this.foreignKeys.every(key => instance.get(key.sourceKey) != null))
          .map(instance =>
            Object.fromEntries(
              this.foreignKeys.map(key => [key.targetKey, instance.get(key.sourceKey)]),
            ),
          );

        if (where[Op.or].length === 0) {
          return new Map<any, T | null>();
        }
      } else {
        where[this.targetKey] = {
          [Op.in]: instances
            .map(instance => instance.get(this.foreignKey))
            // only fetch entities that actually have a foreign key set
            .filter(foreignKey => foreignKey != null),
        };
      }
    } else if (this.targetKeyIsPrimary(this.targetKey) && !options.where) {
      const foreignKeyValue = instances[0].get(this.foreignKey);

      if (foreignKeyValue == null) {
        return null;
      }

      return Target.findByPk(foreignKeyValue, options);
    } else {
      // TODO: combine once we can just have the foreignKey in the foreignKeys array all the time
      if (this.isCompositeKey) {
        // Without all of the foreign keys there is nothing to fetch, like with a single foreign key
        if (this.foreignKeys.some(key => instances[0].get(key.sourceKey) == null)) {
          return isManyMode ? new Map<any, T | null>() : null;
        }

        for (const key of this.foreignKeys) {
          where[key.targetKey] = instances[0].get(key.sourceKey);
        }
      } else {
        where[this.targetKey] = instances[0].get(this.foreignKey);
      }

      options.limit = null;
    }

    options.where = options.where ? { [Op.and]: [where, options.where] } : where;

    if (isManyMode) {
      const results = await Target.findAll(options);
      const result = new Map<any, T | null>();

      for (const instance of results) {
        // A composite key is represented by its values joined into a string
        const resultKey = this.isCompositeKey
          ? this.foreignKeys.map(key => instance.get(key.targetKey, { raw: true })).join('&')
          : instance.get(this.targetKey, { raw: true });

        result.set(resultKey, instance);
      }

      return result;
    }

    return Target.findOne(options);
  }

  /**
   * Set the associated model.
   *
   * @param sourceInstance the source instance
   * @param associatedInstance An persisted instance or the primary key of an instance to associate with this. Pass `null` to remove the association.
   * @param options options passed to `this.save`
   */
  async set(
    sourceInstance: S,
    associatedInstance: T | T[TargetKey] | null,
    options: BelongsToSetAssociationMixinOptions<T> = {},
  ): Promise<void> {
    let foreignKeys: string[];

    if (this.isCompositeKey) {
      if (associatedInstance != null && !(associatedInstance instanceof this.target)) {
        throw new AssociationError(
          `Cannot set a belongsTo association with a composite foreign key from ${this.source.name} to ${this.target.name} using a single value. Pass an instance or null instead.`,
        );
      }

      foreignKeys = this.foreignKeys.map(key => key.sourceKey);
      for (const key of this.foreignKeys) {
        sourceInstance.set(
          key.sourceKey,
          associatedInstance == null ? null : (associatedInstance as T).get(key.targetKey),
        );
      }
    } else {
      let value = associatedInstance;

      if (associatedInstance != null && associatedInstance instanceof this.target) {
        value = associatedInstance[this.targetKey];
      }

      foreignKeys = [this.foreignKey];
      sourceInstance.set(this.foreignKey, value);
    }

    if (options.save === false) {
      return;
    }

    // passes the changed fields to save, so only those fields get updated.
    await sourceInstance.save({
      fields: foreignKeys,
      association: true,
      ...options,
    });
  }

  /**
   * Create a new instance of the associated model and associate it with this.
   *
   * @param sourceInstance the source instance
   * @param values values to create associated model instance with
   * @param options Options passed to `target.create` and setAssociation.
   *
   * @returns The created target model
   */
  async create(
    sourceInstance: S,
    // @ts-expect-error -- {} is not always assignable to 'values', but Target.create will enforce this, not us.
    values: CreationAttributes<T> = {},
    options: BelongsToCreateAssociationMixinOptions<T> = {},
  ): Promise<T> {
    values = values || {};
    options = options || {};

    const newAssociatedObject = await this.target.create(values, options);
    await this.set(sourceInstance, newAssociatedObject, options);

    return newAssociatedObject;
  }
}

// workaround https://github.com/evanw/esbuild/issues/1260
Object.defineProperty(BelongsToAssociation, 'name', {
  value: 'BelongsTo',
});

export type NormalizedBelongsToOptions<
  SourceKey extends string,
  TargetKey extends string,
> = NormalizeBaseAssociationOptions<BelongsToOptions<SourceKey, TargetKey>>;

/**
 * Options provided when associating models with belongsTo relationship
 *
 * @see Association class belongsTo method
 */
export interface BelongsToOptions<
  SourceKey extends string,
  TargetKey extends string,
> extends AssociationOptions<SourceKey> {
  /**
   * The name of the field to use as the key for the association in the target table. Defaults to the primary
   * key of the target table
   */
  targetKey?: TargetKey;

  inverse?: {
    type: 'hasMany' | 'hasOne';
    as?: string;
    scope?: AssociationOptions<any>['scope'];
  };
}

/**
 * The options for the getAssociation mixin of the belongsTo association.
 *
 * @see BelongsToGetAssociationMixin
 */
export interface BelongsToGetAssociationMixinOptions<T extends Model> extends FindOptions<
  Attributes<T>
> {
  /**
   * Apply a scope on the related model, or remove its default scope by passing false.
   */
  scope?: string | string[] | boolean;

  /**
   * Apply a schema on the related model
   */
  schema?: string;
  schemaDelimiter?: string;
}

/**
 * The getAssociation mixin applied to models with belongsTo.
 * An example of usage is as follows:
 *
 * ```typescript
 * class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
 *  declare getRole: BelongsToGetAssociationMixin<Role>;
 * }
 *
 * User.belongsTo(Role);
 * ```
 *
 * @see Model.belongsTo
 */
// TODO: in the future, type the return value based on whether the foreign key is nullable or not on the source model.
//   if nullable, return TModel | null
//   https://github.com/sequelize/meetings/issues/14
export type BelongsToGetAssociationMixin<T extends Model> = (
  options?: BelongsToGetAssociationMixinOptions<T>,
) => Promise<T | null>;

/**
 * The options for the setAssociation mixin of the belongsTo association.
 *
 * @see BelongsToSetAssociationMixin
 */
export interface BelongsToSetAssociationMixinOptions<T extends Model> extends SaveOptions<
  Attributes<T>
> {
  /**
   * Skip saving this after setting the foreign key if false.
   */
  save?: boolean;
}

/**
 * The setAssociation mixin applied to models with belongsTo.
 * An example of usage is as follows:
 *
 * ```typescript
 * class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
 *  declare setRole: BelongsToSetAssociationMixin<Role, Role['id']>;
 * }
 *
 * User.belongsTo(Role);
 * ```
 *
 * @see Model.belongsTo
 *
 * @template TargetKeyType The type of the attribute that the foreign key references.
 */
export type BelongsToSetAssociationMixin<T extends Model, TargetKeyType> = (
  newAssociation?: T | TargetKeyType,
  options?: BelongsToSetAssociationMixinOptions<T>,
) => Promise<void>;

/**
 * The options for the createAssociation mixin of the belongsTo association.
 *
 * @see BelongsToCreateAssociationMixin
 */
export interface BelongsToCreateAssociationMixinOptions<T extends Model>
  extends CreateOptions<Attributes<T>>, BelongsToSetAssociationMixinOptions<T> {}

/**
 * The createAssociation mixin applied to models with belongsTo.
 * An example of usage is as follows:
 *
 * ```typescript
 * class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
 *   declare createRole: BelongsToCreateAssociationMixin<Role>;
 * }
 *
 * User.belongsTo(Role);
 * ```
 *
 * @see Model.belongsTo
 */
export type BelongsToCreateAssociationMixin<T extends Model> = (
  values?: CreationAttributes<T>,
  options?: BelongsToCreateAssociationMixinOptions<T>,
) => Promise<T>;
