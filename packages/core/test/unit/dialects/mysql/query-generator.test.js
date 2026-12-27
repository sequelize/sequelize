'use strict';

const each = require('lodash/each');

const chai = require('chai');

const expect = chai.expect;

const Support = require('../../../support');

const dialect = Support.getTestDialect();
const { MySqlQueryGenerator } = require('@sequelize/mysql');
const { createSequelizeInstance } = require('../../../support');

if (dialect === 'mysql') {
  describe('[MYSQL Specific] QueryGenerator', () => {
    const suites = {
      renameColumnQuery: [
        {
          arguments: ['myTable', 'full_name', { display_name: 'VARCHAR(511)' }],
          expectation: 'ALTER TABLE `myTable` RENAME COLUMN `full_name` TO `display_name`;',
          context: MySqlQueryGenerator,
        },
      ],
    };

    each(suites, (tests, suiteTitle) => {
      describe(suiteTitle, () => {
        for (const test of tests) {
          const query = test.expectation.query || test.expectation;
          const title = `MySQL correctly returns ${query} for ${JSON.stringify(test.arguments)}`;
          it(title, () => {
            const sequelize = createSequelizeInstance({
              ...test.sequelizeOptions,
              ...(test.context && test.context.options),
            });

            if (test.needsSequelize && typeof test.arguments[1] === 'function') {
              test.arguments[1] = test.arguments[1](sequelize);
            }

            const queryGenerator = sequelize.queryGenerator;

            const conditions = queryGenerator[suiteTitle](...test.arguments);
            expect(conditions).to.deep.equal(test.expectation);
          });
        }
      });
    });
  });
}
