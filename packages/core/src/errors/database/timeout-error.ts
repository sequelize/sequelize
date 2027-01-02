import type { DatabaseErrorParent } from '../database-error.js';
import { DatabaseError } from '../database-error.js';

/**
 * Thrown when a database query times out because of a deadlock
 */
export class TimeoutError extends DatabaseError {
  constructor(parent: DatabaseErrorParent) {
    super(parent);
    this.name = 'SequelizeTimeoutError';
  }
}
