import { PostgresQueryGenerator as QueryGenerator } from '@sequelize/postgres';
import { expect } from 'chai';
import dayjs from 'dayjs';
import each from 'lodash/each.js';
import * as Support from '../../../support.js';

const dialect = Support.getTestDialect();

if (dialect.startsWith('postgres')) {
  describe('[POSTGRES Specific] QueryGenerator', () => {
    Support.allowDeprecationsInSuite(['SEQUELIZE0023']);

    describe('createFunction()', () => {
      it('wraps a plpgsql body in BEGIN ... END', function () {
        const queryGenerator: any = new QueryGenerator(this.sequelize.dialect);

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
        const queryGenerator: any = new QueryGenerator(this.sequelize.dialect);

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
        {
          // Regression test for https://github.com/sequelize/sequelize/issues/17544
          title:
            "should not treat a DEFAULT value containing 'REFERENCES' as a foreign key, and should still emit DROP NOT NULL",
          arguments: ['myTable', { status: "VARCHAR(255) DEFAULT 'PREFERENCES'" }],
          expectation: `ALTER TABLE "myTable" ALTER COLUMN "status" DROP NOT NULL;ALTER TABLE "myTable" ALTER COLUMN "status" DROP DEFAULT;ALTER TABLE "myTable" ALTER COLUMN "status" TYPE VARCHAR(255);ALTER TABLE "myTable" ALTER COLUMN "status" SET DEFAULT 'PREFERENCES';`,
        },
        {
          title:
            "should not treat a DEFAULT value that is exactly 'REFERENCES' as a foreign key, and should still emit DROP NOT NULL",
          arguments: ['myTable', { status: "VARCHAR(255) DEFAULT 'REFERENCES'" }],
          expectation: `ALTER TABLE "myTable" ALTER COLUMN "status" DROP NOT NULL;ALTER TABLE "myTable" ALTER COLUMN "status" DROP DEFAULT;ALTER TABLE "myTable" ALTER COLUMN "status" TYPE VARCHAR(255);ALTER TABLE "myTable" ALTER COLUMN "status" SET DEFAULT 'REFERENCES';`,
        },
      ],

      bulkInsertQuery: [
        {
          arguments: ['myTable', [{ name: 'foo' }, { name: 'bar' }]],
          expectation: 'INSERT INTO "myTable" ("name") VALUES (\'foo\'),(\'bar\');',
        },
        {
          arguments: ['myTable', [{ name: 'foo' }, { name: 'bar' }], { ignoreDuplicates: true }],
          expectation:
            'INSERT INTO "myTable" ("name") VALUES (\'foo\'),(\'bar\') ON CONFLICT DO NOTHING;',
        },
        {
          arguments: ['myTable', [{ name: 'foo' }, { name: 'bar' }], { returning: true }],
          expectation: 'INSERT INTO "myTable" ("name") VALUES (\'foo\'),(\'bar\') RETURNING *;',
        },
        {
          arguments: [
            'myTable',
            [{ name: 'foo' }, { name: 'bar' }],
            { returning: ['id', 'sentToId'] },
          ],
          expectation:
            'INSERT INTO "myTable" ("name") VALUES (\'foo\'),(\'bar\') RETURNING "id", "sentToId";',
        },
        {
          arguments: [
            'myTable',
            [{ name: 'foo' }, { name: 'bar' }],
            { ignoreDuplicates: true, returning: true },
          ],
          expectation:
            'INSERT INTO "myTable" ("name") VALUES (\'foo\'),(\'bar\') ON CONFLICT DO NOTHING RETURNING *;',
        },
        {
          arguments: ['myTable', [{ name: "foo';DROP TABLE myTable;" }, { name: 'bar' }]],
          expectation:
            "INSERT INTO \"myTable\" (\"name\") VALUES ('foo'';DROP TABLE myTable;'),('bar');",
        },
        {
          arguments: [
            'myTable',
            [
              {
                name: 'foo',
                birthday: dayjs('2011-03-27 10:01:55 +0000', 'YYYY-MM-DD HH:mm:ss Z').toDate(),
              },
              {
                name: 'bar',
                birthday: dayjs('2012-03-27 10:01:55 +0000', 'YYYY-MM-DD HH:mm:ss Z').toDate(),
              },
            ],
          ],
          expectation:
            "INSERT INTO \"myTable\" (\"name\",\"birthday\") VALUES ('foo','2011-03-27 10:01:55.000 +00:00'),('bar','2012-03-27 10:01:55.000 +00:00');",
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', foo: 1 },
              { name: 'bar', foo: 2 },
            ],
          ],
          expectation: 'INSERT INTO "myTable" ("name","foo") VALUES (\'foo\',1),(\'bar\',2);',
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', nullValue: null },
              { name: 'bar', nullValue: null },
            ],
          ],
          expectation:
            'INSERT INTO "myTable" ("name","nullValue") VALUES (\'foo\',NULL),(\'bar\',NULL);',
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', nullValue: null },
              { name: 'bar', nullValue: null },
            ],
          ],
          expectation:
            'INSERT INTO "myTable" ("name","nullValue") VALUES (\'foo\',NULL),(\'bar\',NULL);',
          context: { options: { omitNull: false } },
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', nullValue: null },
              { name: 'bar', nullValue: null },
            ],
          ],
          expectation:
            'INSERT INTO "myTable" ("name","nullValue") VALUES (\'foo\',NULL),(\'bar\',NULL);',
          context: { options: { omitNull: true } }, // Note: We don't honour this because it makes little sense when some rows may have nulls and others not
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', nullValue: undefined },
              { name: 'bar', nullValue: undefined },
            ],
          ],
          expectation:
            'INSERT INTO "myTable" ("name","nullValue") VALUES (\'foo\',NULL),(\'bar\',NULL);',
          context: { options: { omitNull: true } }, // Note: As above
        },
        {
          arguments: [
            { schema: 'mySchema', tableName: 'myTable' },
            [{ name: 'foo' }, { name: 'bar' }],
          ],
          expectation: 'INSERT INTO "mySchema"."myTable" ("name") VALUES (\'foo\'),(\'bar\');',
        },
        {
          arguments: [
            { schema: 'mySchema', tableName: 'myTable' },
            [
              { name: JSON.stringify({ info: 'Look ma a " quote' }) },
              { name: JSON.stringify({ info: 'Look ma another " quote' }) },
            ],
          ],
          expectation:
            'INSERT INTO "mySchema"."myTable" ("name") VALUES (\'{"info":"Look ma a \\" quote"}\'),(\'{"info":"Look ma another \\" quote"}\');',
        },
        {
          arguments: [
            { schema: 'mySchema', tableName: 'myTable' },
            [{ name: "foo';DROP TABLE mySchema.myTable;" }, { name: 'bar' }],
          ],
          expectation:
            'INSERT INTO "mySchema"."myTable" ("name") VALUES (\'foo\'\';DROP TABLE mySchema.myTable;\'),(\'bar\');',
        },
        {
          arguments: [
            { schema: 'mySchema', tableName: 'myTable' },
            [{ name: 'foo' }, { name: 'bar' }],
            { updateOnDuplicate: ['name'], upsertKeys: ['name'] },
          ],
          expectation:
            'INSERT INTO "mySchema"."myTable" ("name") VALUES (\'foo\'),(\'bar\') ON CONFLICT ("name") DO UPDATE SET "name"=EXCLUDED."name";',
        },

        // Variants when quoteIdentifiers is false
        {
          arguments: ['myTable', [{ name: 'foo' }, { name: 'bar' }]],
          expectation: "INSERT INTO myTable (name) VALUES ('foo'),('bar');",
          context: { options: { quoteIdentifiers: false } },
        },
        {
          arguments: ['myTable', [{ name: "foo';DROP TABLE myTable;" }, { name: 'bar' }]],
          expectation: "INSERT INTO myTable (name) VALUES ('foo'';DROP TABLE myTable;'),('bar');",
          context: { options: { quoteIdentifiers: false } },
        },
        {
          arguments: [
            'myTable',
            [
              {
                name: 'foo',
                birthday: dayjs('2011-03-27 10:01:55 +0000', 'YYYY-MM-DD HH:mm:ss Z').toDate(),
              },
              {
                name: 'bar',
                birthday: dayjs('2012-03-27 10:01:55 +0000', 'YYYY-MM-DD HH:mm:ss Z').toDate(),
              },
            ],
          ],
          expectation:
            "INSERT INTO myTable (name,birthday) VALUES ('foo','2011-03-27 10:01:55.000 +00:00'),('bar','2012-03-27 10:01:55.000 +00:00');",
          context: { options: { quoteIdentifiers: false } },
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', foo: 1 },
              { name: 'bar', foo: 2 },
            ],
          ],
          expectation: "INSERT INTO myTable (name,foo) VALUES ('foo',1),('bar',2);",
          context: { options: { quoteIdentifiers: false } },
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', nullValue: null },
              { name: 'bar', nullValue: null },
            ],
          ],
          expectation: `INSERT INTO myTable (name,nullValue) VALUES ('foo',NULL),('bar',NULL);`,
          context: { options: { quoteIdentifiers: false } },
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', nullValue: null },
              { name: 'bar', nullValue: null },
            ],
          ],
          expectation: `INSERT INTO myTable (name,nullValue) VALUES ('foo',NULL),('bar',NULL);`,
          context: { options: { quoteIdentifiers: false, omitNull: false } },
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', nullValue: null },
              { name: 'bar', nullValue: null },
            ],
          ],
          expectation: `INSERT INTO myTable (name,nullValue) VALUES ('foo',NULL),('bar',NULL);`,
          context: { options: { omitNull: true, quoteIdentifiers: false } }, // Note: We don't honour this because it makes little sense when some rows may have nulls and others not
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', nullValue: undefined },
              { name: 'bar', nullValue: undefined },
            ],
          ],
          expectation: `INSERT INTO myTable (name,nullValue) VALUES ('foo',NULL),('bar',NULL);`,
          context: { options: { omitNull: true, quoteIdentifiers: false } }, // Note: As above
        },
        {
          arguments: [
            { schema: 'mySchema', tableName: 'myTable' },
            [{ name: 'foo' }, { name: 'bar' }],
          ],
          expectation: `INSERT INTO mySchema.myTable (name) VALUES ('foo'),('bar');`,
          context: { options: { quoteIdentifiers: false } },
        },
        {
          arguments: [
            { schema: 'mySchema', tableName: 'myTable' },
            [
              { name: JSON.stringify({ info: 'Look ma a " quote' }) },
              { name: JSON.stringify({ info: 'Look ma another " quote' }) },
            ],
          ],
          expectation:
            'INSERT INTO mySchema.myTable (name) VALUES (\'{"info":"Look ma a \\" quote"}\'),(\'{"info":"Look ma another \\" quote"}\');',
          context: { options: { quoteIdentifiers: false } },
        },
        {
          arguments: [
            { schema: 'mySchema', tableName: 'myTable' },
            [{ name: "foo';DROP TABLE mySchema.myTable;" }, { name: 'bar' }],
          ],
          expectation:
            "INSERT INTO mySchema.myTable (name) VALUES ('foo'';DROP TABLE mySchema.myTable;'),('bar');",
          context: { options: { quoteIdentifiers: false } },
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

            const conditions = (queryGenerator as any)[suiteTitle](...test.arguments);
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
