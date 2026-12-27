'use strict';

const each = require('lodash/each');

const chai = require('chai');

const expect = chai.expect;
const { PostgresQueryGenerator: QueryGenerator } = require('@sequelize/postgres');
const Support = require('../../../support');

const dialect = Support.getTestDialect();

if (dialect.startsWith('postgres')) {
  describe('[POSTGRES Specific] QueryGenerator', () => {
    Support.allowDeprecationsInSuite(['SEQUELIZE0023']);

    describe('createFunction()', () => {
      it('wraps a plpgsql body in BEGIN ... END', function () {
        const queryGenerator = new QueryGenerator(this.sequelize.dialect);

        expect(
          queryGenerator.createFunction(
            'my_func',
            [{ type: 'integer', name: 'x' }],
            'integer',
            'plpgsql',
            'return x;',
          ),
        ).to.equal(
          `CREATE FUNCTION my_func(x integer) RETURNS integer AS $func$  BEGIN return x; END; $func$ language 'plpgsql';`,
        );
      });

      it('does not wrap a sql body in BEGIN ... END and emits the language in lowercase', function () {
        const queryGenerator = new QueryGenerator(this.sequelize.dialect);

        expect(
          queryGenerator.createFunction(
            'my_func',
            [{ type: 'integer', name: 'x' }],
            'integer',
            'SQL',
            'select x;',
          ),
        ).to.equal(
          `CREATE FUNCTION my_func(x integer) RETURNS integer AS $func$  select x; $func$ language 'sql';`,
        );
      });
    });

    const suites = {
      changeColumnQuery: [
        {
          arguments: [
            'myTable',
            {
              col_1: "ENUM('value 1', 'value 2') NOT NULL",
              col_2: "ENUM('value 3', 'value 4') NOT NULL",
            },
          ],
          expectation: `ALTER TABLE "myTable" ALTER COLUMN "col_1" SET NOT NULL;ALTER TABLE "myTable" ALTER COLUMN "col_1" DROP DEFAULT;DO 'BEGIN CREATE TYPE "public"."enum_myTable_col_1" AS ENUM(''value 1'', ''value 2''); EXCEPTION WHEN duplicate_object THEN null; END';ALTER TABLE "myTable" ALTER COLUMN "col_1" TYPE "public"."enum_myTable_col_1" USING ("col_1"::"public"."enum_myTable_col_1");ALTER TABLE "myTable" ALTER COLUMN "col_2" SET NOT NULL;ALTER TABLE "myTable" ALTER COLUMN "col_2" DROP DEFAULT;DO 'BEGIN CREATE TYPE "public"."enum_myTable_col_2" AS ENUM(''value 3'', ''value 4''); EXCEPTION WHEN duplicate_object THEN null; END';ALTER TABLE "myTable" ALTER COLUMN "col_2" TYPE "public"."enum_myTable_col_2" USING ("col_2"::"public"."enum_myTable_col_2");`,
        },
        {
          arguments: ['myTable', { col_1: `ENUM('value 1', 'value 2') DEFAULT 'value 1'` }],
          expectation: `ALTER TABLE "myTable" ALTER COLUMN "col_1" DROP NOT NULL;ALTER TABLE "myTable" ALTER COLUMN "col_1" DROP DEFAULT;DO 'BEGIN CREATE TYPE "public"."enum_myTable_col_1" AS ENUM(''value 1'', ''value 2''); EXCEPTION WHEN duplicate_object THEN null; END';ALTER TABLE "myTable" ALTER COLUMN "col_1" TYPE "public"."enum_myTable_col_1" USING ("col_1"::"public"."enum_myTable_col_1");ALTER TABLE "myTable" ALTER COLUMN "col_1" SET DEFAULT 'value 1';`,
        },
        {
          arguments: ['myTable', { col_2: `ENUM('value 1', 'value 2')[]` }],
          expectation: `ALTER TABLE "myTable" ALTER COLUMN "col_2" DROP NOT NULL;ALTER TABLE "myTable" ALTER COLUMN "col_2" DROP DEFAULT;DO 'BEGIN CREATE TYPE "public"."enum_myTable_col_2" AS ENUM(''value 1'', ''value 2''); EXCEPTION WHEN duplicate_object THEN null; END';ALTER TABLE "myTable" ALTER COLUMN "col_2" TYPE "public"."enum_myTable_col_2"[] USING ("col_2"::"public"."enum_myTable_col_2"[]);`,
        },
        {
          arguments: ['myTable', { col_3: `ENUM('value 1', 'value 2')[] UNIQUE` }],
          expectation: `ALTER TABLE "myTable" ALTER COLUMN "col_3" DROP NOT NULL;ALTER TABLE "myTable" ALTER COLUMN "col_3" DROP DEFAULT;DO 'BEGIN CREATE TYPE "public"."enum_myTable_col_3" AS ENUM(''value 1'', ''value 2''); EXCEPTION WHEN duplicate_object THEN null; END';ALTER TABLE "myTable"  ADD UNIQUE ("col_3");ALTER TABLE "myTable" ALTER COLUMN "col_3" TYPE "public"."enum_myTable_col_3"[] USING ("col_3"::"public"."enum_myTable_col_3"[]);`,
        },
      ],

      createTrigger: [
        {
          arguments: ['myTable', 'myTrigger', 'after', ['insert'], 'myFunction', [], []],
          expectation:
            'CREATE TRIGGER "myTrigger" AFTER INSERT ON "myTable" EXECUTE PROCEDURE myFunction();',
        },
        {
          arguments: [
            'myTable',
            'myTrigger',
            'before',
            ['insert', 'update'],
            'myFunction',
            [{ name: 'bar', type: 'INTEGER' }],
            [],
          ],
          expectation:
            'CREATE TRIGGER "myTrigger" BEFORE INSERT OR UPDATE ON "myTable" EXECUTE PROCEDURE myFunction(bar INTEGER);',
        },
        {
          arguments: [
            'myTable',
            'myTrigger',
            'instead_of',
            ['insert', 'update'],
            'myFunction',
            [],
            ['FOR EACH ROW'],
          ],
          expectation:
            'CREATE TRIGGER "myTrigger" INSTEAD OF INSERT OR UPDATE ON "myTable" FOR EACH ROW EXECUTE PROCEDURE myFunction();',
        },
        {
          arguments: [
            'myTable',
            'myTrigger',
            'after_constraint',
            ['insert', 'update'],
            'myFunction',
            [{ name: 'bar', type: 'INTEGER' }],
            ['FOR EACH ROW'],
          ],
          expectation:
            'CREATE CONSTRAINT TRIGGER "myTrigger" AFTER INSERT OR UPDATE ON "myTable" FOR EACH ROW EXECUTE PROCEDURE myFunction(bar INTEGER);',
        },
      ],

      dropTrigger: [
        {
          arguments: ['myTable', 'myTrigger'],
          expectation: 'DROP TRIGGER "myTrigger" ON "myTable" RESTRICT;',
        },
      ],

      renameTrigger: [
        {
          arguments: ['myTable', 'oldTrigger', 'newTrigger'],
          expectation: 'ALTER TRIGGER "oldTrigger" ON "myTable" RENAME TO "newTrigger";',
        },
      ],
    };

    each(suites, (tests, suiteTitle) => {
      describe(suiteTitle, () => {
        for (const test of tests) {
          const query = test.expectation.query || test.expectation;
          const title = `Postgres correctly returns ${query} for ${JSON.stringify(test.arguments)}`;
          it(title, () => {
            const newSequelize = Support.createSequelizeInstance({
              ...test.context?.options,
            });

            const queryGenerator = newSequelize.queryGenerator;

            if (test.needsSequelize && typeof test.arguments[1] === 'function') {
              test.arguments[1] = test.arguments[1](newSequelize);
            }

            const conditions = queryGenerator[suiteTitle](...test.arguments);
            expect(conditions).to.deep.equal(test.expectation);
          });
        }
      });
    });

    describe('fromArray()', () => {
      beforeEach(function () {
        this.queryGenerator = new QueryGenerator(this.sequelize.dialect);
      });

      const tests = [
        {
          title: 'should convert an enum with no quoted strings to an array',
          arguments: '{foo,bar,foobar}',
          expectation: ['foo', 'bar', 'foobar'],
        },
        {
          title: 'should convert an enum starting with a quoted string to an array',
          arguments: '{"foo bar",foo,bar}',
          expectation: ['foo bar', 'foo', 'bar'],
        },
        {
          title: 'should convert an enum ending with a quoted string to an array',
          arguments: '{foo,bar,"foo bar"}',
          expectation: ['foo', 'bar', 'foo bar'],
        },
        {
          title: 'should convert an enum with a quoted string in the middle to an array',
          arguments: '{foo,"foo bar",bar}',
          expectation: ['foo', 'foo bar', 'bar'],
        },
        {
          title: 'should convert an enum full of quoted strings to an array',
          arguments: '{"foo bar","foo bar","foo bar"}',
          expectation: ['foo bar', 'foo bar', 'foo bar'],
        },
      ];

      each(tests, test => {
        it(test.title, function () {
          const convertedText = this.queryGenerator.fromArray(test.arguments);
          expect(convertedText).to.deep.equal(test.expectation);
        });
      });
    });
  });
}
