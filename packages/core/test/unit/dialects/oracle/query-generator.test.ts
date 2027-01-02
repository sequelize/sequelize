import { DataTypes, sql } from '@sequelize/core';
import { expect } from 'chai';
import each from 'lodash/each.js';
import {
  allowDeprecationsInSuite,
  createSequelizeInstance,
  getTestDialect,
} from '../../../support.js';

if (getTestDialect() === 'oracle') {
  describe('[Oracle Specific] QueryGenerator', () => {
    allowDeprecationsInSuite(['SEQUELIZE0023']);
    const sequelize = createSequelizeInstance();
    const dialect = sequelize.dialect;
    const integerDialect = new DataTypes.INTEGER().toDialectDataType(dialect);
    const dateDialect = new DataTypes.DATE().toDialectDataType(dialect);
    const dateOnlyDialect = new DataTypes.DATEONLY().toDialectDataType(dialect);

    const suites: Record<string, any[]> = {
      changeColumnQuery: [
        {
          arguments: [
            'myTable',
            {
              col_1: "ENUM('value 1', 'value 2') NOT NULL",
              col_2: "ENUM('value 3', 'value 4') NOT NULL",
            },
          ],
          expectation: `DECLARE CONS_NAME VARCHAR2(200); BEGIN BEGIN EXECUTE IMMEDIATE 'ALTER TABLE "myTable" MODIFY "col_1" ENUM(''value 1'', ''value 2'') NOT NULL'; EXCEPTION WHEN OTHERS THEN  IF SQLCODE = -1442 OR SQLCODE = -1451 THEN    EXECUTE IMMEDIATE 'ALTER TABLE "myTable" MODIFY "col_1" ENUM(''value 1'', ''value 2'') ';  ELSE    RAISE;  END IF; END; BEGIN EXECUTE IMMEDIATE 'ALTER TABLE "myTable" MODIFY "col_2" ENUM(''value 3'', ''value 4'') NOT NULL'; EXCEPTION WHEN OTHERS THEN  IF SQLCODE = -1442 OR SQLCODE = -1451 THEN    EXECUTE IMMEDIATE 'ALTER TABLE "myTable" MODIFY "col_2" ENUM(''value 3'', ''value 4'') ';  ELSE    RAISE;  END IF; END; END;`,
        },
      ],

      bulkInsertQuery: [
        {
          arguments: ['myTable', [{ name: 'foo' }, { name: 'bar' }], {}],
          expectation: `INSERT INTO "myTable" ("name") VALUES (:1)`,
          expectBind: [['foo'], ['bar']],
        },
        {
          arguments: [
            'myTable',
            [
              { date: new Date('2012-11-10T09:10:10Z') },
              { date: new Date('2012-07-10T09:10:10Z') },
            ],
            {},
            { date: { type: dateDialect } },
          ],
          expectation: `INSERT INTO "myTable" ("date") VALUES (:1)`,
          expectBind: [[new Date('2012-11-10T09:10:10Z')], [new Date('2012-07-10T09:10:10Z')]],
        },
        {
          arguments: [
            'myTable',
            [{ day: '2012-11-10' }, { day: new Date('2012-07-10T22:10:10Z') }],
            {},
            { day: { type: dateOnlyDialect } },
          ],
          expectation: `INSERT INTO "myTable" ("day") VALUES (TO_DATE(:1, 'YYYY-MM-DD'))`,
          expectBind: [['2012-11-10'], ['2012-07-10']],
        },
        {
          arguments: [
            'myTable',
            [{ day: null }, { day: '2012-07-10' }, { day: null }],
            {},
            { day: { type: dateOnlyDialect } },
          ],
          expectation: `INSERT INTO "myTable" ("day") VALUES (TO_DATE(:1, 'YYYY-MM-DD'))`,
          expectBind: [[null], ['2012-07-10'], [null]],
        },
        {
          arguments: [
            'myTable',
            [{ count: null }, { count: sql.fn('COALESCE', 7, sql.literal('0')) }],
            {},
            { count: { type: integerDialect } },
          ],
          expectation: `INSERT INTO "myTable" ("count") VALUES (:1)`,
          expectBind: [[null], [7]],
        },
        {
          arguments: [
            'myTable',
            [
              { id: null, name: 'foo' },
              { id: null, name: 'bar' },
            ],
            {},
            { id: { autoIncrement: true, type: integerDialect } },
          ],
          expectation: `INSERT INTO "myTable" ("id","name") VALUES (DEFAULT,:1) RETURNING "id" INTO :2`,
          expectBind: [['foo'], ['bar']],
          outBindAttributes: {
            id: {
              type: 'DB_TYPE_NUMBER',
              dir: 'BIND_OUT',
            },
          },
        },

        // Variants when quoteIdentifiers is false
        {
          arguments: ['myTable', [{ name: 'foo' }, { name: 'bar' }], {}],
          expectation: `INSERT INTO myTable (name) VALUES (:1)`,
          expectBind: [['foo'], ['bar']],
          context: { options: { quoteIdentifiers: false } },
        },
        {
          arguments: [
            'myTable',
            [
              { id: null, name: 'foo' },
              { id: null, name: 'bar' },
            ],
            {},
            { id: { autoIncrement: true, type: integerDialect } },
          ],
          expectation: `INSERT INTO myTable (id,name) VALUES (DEFAULT,:1) RETURNING id INTO :2`,
          expectBind: [['foo'], ['bar']],
          outBindAttributes: {
            id: {
              type: 'DB_TYPE_NUMBER',
              dir: 'BIND_OUT',
            },
          },
          context: { options: { quoteIdentifiers: false } },
        },
      ],
    };

    each(suites, (tests, suiteTitle) => {
      describe(suiteTitle, () => {
        for (const test of tests) {
          const query = test.expectation.query || test.expectation;
          const title = `oracle correctly returns ${query} for ${JSON.stringify(test.arguments)}`;
          it(title, () => {
            const newSequelize = createSequelizeInstance({
              ...test.context?.options,
            });

            const queryGenerator = newSequelize.queryGenerator;

            if (test.needsSequelize && typeof test.arguments[1] === 'function') {
              test.arguments[1] = test.arguments[1](newSequelize);
            }

            const conditions = (queryGenerator as any)[suiteTitle](...test.arguments);
            expect(conditions).to.deep.equal(test.expectation);
            if (test.expectBind) {
              const args = test.arguments;
              const options = args[2];
              expect(options.bind).to.deep.equal(test.expectBind);
              if (test.outBindAttributes) {
                expect(options.outBindAttributes).to.deep.equal(test.outBindAttributes);
              }
            }
          });
        }
      });
    });
  });
}
