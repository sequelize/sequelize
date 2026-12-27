'use strict';

const each = require('lodash/each');

const chai = require('chai');

const expect = chai.expect;
const Support = require('../../../support');

const dialect = Support.getTestDialect();
const { createSequelizeInstance } = require('../../../support');

if (dialect === 'sqlite3') {
  describe('[SQLITE Specific] QueryGenerator', () => {
    const suites = {
      foreignKeyCheckQuery: [
        {
          title: 'Properly quotes table names',
          arguments: ['myTable'],
          expectation: 'PRAGMA foreign_key_check(`myTable`);',
        },
        {
          title: 'Properly quotes table names as schema',
          arguments: [{ schema: 'schema', tableName: 'myTable' }],
          expectation: 'PRAGMA foreign_key_check(`schema.myTable`);',
        },
      ],
    };

    each(suites, (tests, suiteTitle) => {
      describe(suiteTitle, () => {
        for (const test of tests) {
          const query = test.expectation.query || test.expectation;
          const title =
            test.title || `SQLite correctly returns ${query} for ${JSON.stringify(test.arguments)}`;
          it(title, () => {
            const sequelize = createSequelizeInstance({
              ...(test.context && test.context.options),
            });

            if (test.needsSequelize && typeof test.arguments[1] === 'function') {
              test.arguments[1] = test.arguments[1](sequelize);
            }

            const queryGenerator = sequelize.dialect.queryGenerator;

            const conditions = queryGenerator[suiteTitle](...test.arguments);
            expect(conditions).to.deep.equal(test.expectation);
          });
        }
      });
    });
  });
}
