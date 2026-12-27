'use strict';

const each = require('lodash/each');

const chai = require('chai');

const expect = chai.expect;
const Support = require('../../../support');

const dialect = Support.getTestDialect();
const { MariaDbQueryGenerator } = require('@sequelize/mariadb');
const { createSequelizeInstance } = require('../../../support');

if (dialect === 'mariadb') {
  describe(Support.getTestDialectTeaser('QueryGenerator'), () => {
    const suites = {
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
          it(title, async () => {
            const sequelize = createSequelizeInstance({
              ...test.sequelizeOptions,
              ...(test.context && test.context.options),
            });

            if (test.needsSequelize && typeof test.arguments[1] === 'function') {
              test.arguments[1] = test.arguments[1](sequelize);
            }

            const queryGenerator = sequelize.dialect.queryGenerator;

            const conditions = queryGenerator[suiteTitle](...test.arguments);
            try {
              expect(conditions).to.deep.equal(test.expectation);
            } finally {
              await sequelize.close();
            }
          });
        }
      });
    });
  });
}
