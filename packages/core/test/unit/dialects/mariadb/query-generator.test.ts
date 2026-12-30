import { MariaDbQueryGenerator } from '@sequelize/mariadb';
import { expect } from 'chai';
import each from 'lodash/each.js';
import * as Support from '../../../support.js';
import { createSequelizeInstance } from '../../../support.js';

const dialect = Support.getTestDialect();

if (dialect === 'mariadb') {
  describe('[MARIADB Specific] QueryGenerator', () => {
    const suites: Record<string, any[]> = {
      renameColumnQuery: [
        {
          arguments: ['myTable', 'full_name', { display_name: 'VARCHAR(511)' }],
          expectation: 'ALTER TABLE `myTable` RENAME COLUMN `full_name` TO `display_name`;',
          context: MariaDbQueryGenerator,
        },
        {
          arguments: ['myTable', 'full_name', { display_name: 'VARCHAR(511)' }],
          expectation: 'ALTER TABLE `myTable` CHANGE `full_name` `display_name` VARCHAR(511);',
          context: MariaDbQueryGenerator,
          sequelizeOptions: { databaseVersion: '10.4.30' },
        },
      ],
    };

    each(suites, (tests, suiteTitle) => {
      describe(suiteTitle, () => {
        for (const test of tests) {
          const query = test.expectation.query || test.expectation;
          const title = `MariaDB correctly returns ${query} for ${JSON.stringify(test.arguments)}`;
          it(title, () => {
            const sequelize = createSequelizeInstance({
              ...test.sequelizeOptions,
              ...(test.context && test.context.options),
            });

            if (test.needsSequelize && typeof test.arguments[1] === 'function') {
              test.arguments[1] = test.arguments[1](sequelize);
            }

            const queryGenerator = sequelize.dialect.queryGenerator;

            const conditions = (queryGenerator as any)[suiteTitle](...test.arguments);
            expect(conditions).to.deep.equal(test.expectation);
          });
        }
      });
    });
  });
}
