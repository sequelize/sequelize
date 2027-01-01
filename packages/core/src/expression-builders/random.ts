import type { AbstractDialect } from '../abstract-dialect/dialect.js';
import { DialectAwareFn } from './dialect-aware-fn.js';

/**
 * Do not use me directly. Use {@link @sequelize/core!sql.random}
 */
export class Random extends DialectAwareFn {
  get maxArgCount() {
    return 0;
  }

  get minArgCount() {
    return 0;
  }

  supportsJavaScript(): boolean {
    return true;
  }

  applyForJavaScript(): unknown {
    return Math.random();
  }

  supportsDialect(dialect: AbstractDialect): boolean {
    return dialect.supports.randomFloatGeneration;
  }

  applyForDialect(dialect: AbstractDialect): string {
    return dialect.queryGenerator.getRandomFloatFunctionCall();
  }
}
