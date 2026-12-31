import { DataTypes, sql } from '@sequelize/core';
import { expect } from 'chai';
import each from 'lodash/each.js';
import * as Support from '../../../support.js';

if (Support.getTestDialect() === 'oracle') {
  describe('[Oracle Specific] QueryGenerator', () => {
    Support.allowDeprecationsInSuite(['SEQUELIZE0023']);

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
    };

    each(suites, (tests, suiteTitle) => {
      describe(suiteTitle, () => {
        for (const test of tests) {
          const query = test.expectation.query || test.expectation;
          const title = `oracle correctly returns ${query} for ${JSON.stringify(test.arguments)}`;
          it(title, () => {
            const newSequelize = Support.createSequelizeInstance({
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

    describe('bulkInsertQuery', () => {
      const sequelize = Support.createSequelizeInstance();
      const { dialect, queryGenerator } = sequelize;
      const integerDialect = new DataTypes.INTEGER().toDialectDataType(dialect);
      const dateDialect = new DataTypes.DATE().toDialectDataType(dialect);
      const dateOnlyDialect = new DataTypes.DATEONLY().toDialectDataType(dialect);

      it('binds DATE values as dates', () => {
        expect(
          queryGenerator.bulkInsertQuery(
            'myTable',
            [
              { date: new Date('2012-11-10T09:10:10Z') },
              { date: new Date('2012-07-10T09:10:10Z') },
            ],
            {},
            { date: { type: dateDialect } },
          ),
        ).to.deep.equal({
          query: `INSERT INTO "myTable" ("date") VALUES (:1)`,
          bind: [[new Date('2012-11-10T09:10:10Z')], [new Date('2012-07-10T09:10:10Z')]],
        });
      });

      it('binds DATEONLY values as strings converted with TO_DATE', () => {
        expect(
          queryGenerator.bulkInsertQuery(
            'myTable',
            [{ day: '2012-11-10' }, { day: new Date('2012-07-10T22:10:10Z') }],
            {},
            { day: { type: dateOnlyDialect } },
          ),
        ).to.deep.equal({
          query: `INSERT INTO "myTable" ("day") VALUES (TO_DATE(:1, 'YYYY-MM-DD'))`,
          bind: [['2012-11-10'], ['2012-07-10']],
        });
      });

      it('uses the same SQL for null DATEONLY values as for other values', () => {
        expect(
          queryGenerator.bulkInsertQuery(
            'myTable',
            [{ day: null }, { day: '2012-07-10' }, { day: null }],
            {},
            { day: { type: dateOnlyDialect } },
          ),
        ).to.deep.equal({
          query: `INSERT INTO "myTable" ("day") VALUES (TO_DATE(:1, 'YYYY-MM-DD'))`,
          bind: [[null], ['2012-07-10'], [null]],
        });
      });

      it('binds the values of SQL expressions', () => {
        expect(
          queryGenerator.bulkInsertQuery(
            'myTable',
            [{ count: null }, { count: sql.fn('COALESCE', 7, sql.literal('0')) }],
            {},
            { count: { type: integerDialect } },
          ),
        ).to.deep.equal({
          query: `INSERT INTO "myTable" ("count") VALUES (:1)`,
          bind: [[null], [7]],
        });
      });
    });
  });
}
