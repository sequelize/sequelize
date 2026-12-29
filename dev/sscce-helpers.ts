import type { AbstractDialect, Options, Sequelize } from '@sequelize/core';
import * as Support from '../packages/core/test/support.js';

export function createSequelizeInstance<Dialect extends AbstractDialect>(
  options: Options<Dialect>,
): Sequelize<Dialect> {
  return Support.createSequelizeInstance({
    logging: console.debug,
    logQueryParameters: true,
    ...options,
  });
}
