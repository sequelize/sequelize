import { expect } from 'chai';
import each from 'lodash/each.js';
import * as Support from '../../../support.js';
import { createSequelizeInstance } from '../../../support.js';

const dialect = Support.getTestDialect();

if (dialect === 'snowflake') {
  describe('[SNOWFLAKE Specific] QueryGenerator', () => {
    Support.allowDeprecationsInSuite(['SEQUELIZE0023']);

    const suites: Record<string, any[]> = {};

    each(suites, (tests, suiteTitle) => {
      describe(suiteTitle, () => {
        for (const test of tests) {
          const query = test.expectation.query || test.expectation;
          const title = `SNOWFLAKE correctly returns ${query} for ${JSON.stringify(test.arguments)}`;
          it(title, () => {
            const sequelize = createSequelizeInstance({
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
