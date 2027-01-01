import { EMPTY_ARRAY } from '@sequelize/utils';
import { isDeepStrictEqual } from 'node:util';
import { classToInvokable } from './utils/class-to-invokable.js';

/**
 * Can be used to make foreign key constraints deferrable.
 * This is only supported in PostgreSQL.
 *
 * The foreign keys can be configured like this. It will create a foreign key
 * that will check the constraints immediately when the data was inserted.
 *
 * ```ts #deferrable +imports
 * import { DataTypes, Deferrable, Model } from '@sequelize/core';
 *
 * class Task extends Model {}
 *
 * Task.init(
 *   {
 *     userId: {
 *       type: DataTypes.INTEGER,
 *       references: {
 *         model: User,
 *         key: 'id',
 *         deferrable: Deferrable.INITIALLY_IMMEDIATE,
 *       },
 *     },
 *   },
 *   { sequelize },
 * );
 * ```
 */
export enum Deferrable {
  INITIALLY_DEFERRED = 'INITIALLY_DEFERRED',
  INITIALLY_IMMEDIATE = 'INITIALLY_IMMEDIATE',
  NOT = 'NOT',
}

/**
 * Can be used to set constraints deferrable within a transaction.
 * This is only supported in PostgreSQL.
 *
 * The constraints can be configured to be deferrable in a transaction like this.
 * It will trigger a query once the transaction has been started and set the constraints
 * to be checked at the very end of the transaction.
 *
 * ```ts #constraint-checking +imports
 * import { ConstraintChecking } from '@sequelize/core';
 *
 * await sequelize.transaction(
 *   { constraintChecking: ConstraintChecking.DEFERRED },
 *   async transaction => {
 *     // your queries
 *   },
 * );
 * ```
 */
export class ConstraintChecking {
  toString() {
    return this.constructor.name;
  }

  isEqual(_other: unknown): boolean {
    throw new Error('isEqual implementation missing');
  }

  static toString() {
    return this.name;
  }

  get constraints(): readonly string[] {
    throw new Error('constraints getter implementation missing');
  }

  /**
   * Will trigger an additional query at the beginning of a
   * transaction which sets the constraints to deferred.
   */
  static get DEFERRED() {
    return ConstraintCheckingDeferred;
  }

  /**
   * Will trigger an additional query at the beginning of a
   * transaction which sets the constraints to immediately.
   */
  static get IMMEDIATE() {
    return ConstraintCheckingImmediate;
  }
}

class DEFERRED extends ConstraintChecking {
  readonly #constraints: readonly string[];

  constructor(constraints: readonly string[] = EMPTY_ARRAY) {
    super();
    this.#constraints = Object.freeze([...constraints]);
  }

  isEqual(other: unknown): boolean {
    return other instanceof DEFERRED && isDeepStrictEqual(this.#constraints, other.#constraints);
  }

  get constraints(): readonly string[] {
    return this.#constraints;
  }
}

class IMMEDIATE extends ConstraintChecking {
  readonly #constraints: readonly string[];

  constructor(constraints: readonly string[] = EMPTY_ARRAY) {
    super();
    this.#constraints = Object.freeze([...constraints]);
  }

  isEqual(other: unknown): boolean {
    return other instanceof IMMEDIATE && isDeepStrictEqual(this.#constraints, other.#constraints);
  }

  get constraints(): readonly string[] {
    return this.#constraints;
  }
}

const ConstraintCheckingDeferred = classToInvokable(DEFERRED);
const ConstraintCheckingImmediate = classToInvokable(IMMEDIATE);
