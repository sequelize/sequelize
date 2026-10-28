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

      bulkInsertQuery: [
        {
          arguments: ['myTable', [{ name: 'foo' }, { name: 'bar' }]],
          expectation: "INSERT INTO `myTable` (`name`) VALUES ('foo'),('bar');",
        },
        {
          arguments: ['myTable', [{ name: "foo';DROP TABLE myTable;" }, { name: 'bar' }]],
          expectation:
            "INSERT INTO `myTable` (`name`) VALUES ('foo\\';DROP TABLE myTable;'),('bar');",
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', birthday: new Date(Date.UTC(2011, 2, 27, 10, 1, 55)) },
              { name: 'bar', birthday: new Date(Date.UTC(2012, 2, 27, 10, 1, 55)) },
            ],
          ],
          expectation:
            "INSERT INTO `myTable` (`name`,`birthday`) VALUES ('foo','2011-03-27 10:01:55.000'),('bar','2012-03-27 10:01:55.000');",
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', foo: 1 },
              { name: 'bar', foo: 2 },
            ],
          ],
          expectation: "INSERT INTO `myTable` (`name`,`foo`) VALUES ('foo',1),('bar',2);",
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', foo: 1, nullValue: null },
              { name: 'bar', nullValue: null },
            ],
          ],
          expectation:
            "INSERT INTO `myTable` (`name`,`foo`,`nullValue`) VALUES ('foo',1,NULL),('bar',NULL,NULL);",
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', foo: 1, nullValue: null },
              { name: 'bar', foo: 2, nullValue: null },
            ],
          ],
          expectation:
            "INSERT INTO `myTable` (`name`,`foo`,`nullValue`) VALUES ('foo',1,NULL),('bar',2,NULL);",
          context: { options: { omitNull: false } },
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', foo: 1, nullValue: null },
              { name: 'bar', foo: 2, nullValue: null },
            ],
          ],
          expectation:
            "INSERT INTO `myTable` (`name`,`foo`,`nullValue`) VALUES ('foo',1,NULL),('bar',2,NULL);",
          context: { options: { omitNull: true } }, // Note: We don't honour this because it makes little sense when some rows may have nulls and others not
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', foo: 1, nullValue: undefined },
              { name: 'bar', foo: 2, undefinedValue: undefined },
            ],
          ],
          expectation:
            "INSERT INTO `myTable` (`name`,`foo`,`nullValue`,`undefinedValue`) VALUES ('foo',1,NULL,NULL),('bar',2,NULL,NULL);",
          context: { options: { omitNull: true } }, // Note: As above
        },
        {
          arguments: [
            'myTable',
            [
              { name: 'foo', value: true },
              { name: 'bar', value: false },
            ],
          ],
          expectation: "INSERT INTO `myTable` (`name`,`value`) VALUES ('foo',true),('bar',false);",
        },
        {
          arguments: ['myTable', [{ name: 'foo' }, { name: 'bar' }], { ignoreDuplicates: true }],
          expectation: "INSERT IGNORE INTO `myTable` (`name`) VALUES ('foo'),('bar');",
        },
        {
          arguments: [
            'myTable',
            [{ name: 'foo' }, { name: 'bar' }],
            { updateOnDuplicate: ['name'] },
          ],
          expectation:
            "INSERT INTO `myTable` (`name`) VALUES ('foo'),('bar') ON DUPLICATE KEY UPDATE `name`=VALUES(`name`);",
        },
      ],

      changeColumnQuery: [
        {
          title: 'should not treat ENUM value containing REFERENCES as a foreign key (fix #17544)',
          arguments: ['users', { status: "ENUM('PREFERENCES')" }],
          expectation: "ALTER TABLE `users` CHANGE `status` `status` ENUM('PREFERENCES');",
        },
        {
          title: "should not treat an ENUM value that is exactly 'REFERENCES' as a foreign key",
          arguments: ['users', { status: "ENUM('REFERENCES')" }],
          expectation: "ALTER TABLE `users` CHANGE `status` `status` ENUM('REFERENCES');",
        },
        {
          title:
            'should not treat an ENUM value with an escaped quote and REFERENCES as a foreign key',
          arguments: ['users', { status: "ENUM('it\\'s REFERENCES')" }],
          expectation: "ALTER TABLE `users` CHANGE `status` `status` ENUM('it\\'s REFERENCES');",
        },
        {
          title: "should not treat a DEFAULT value that is exactly 'REFERENCES' as a foreign key",
          arguments: ['users', { status: "VARCHAR(255) DEFAULT 'REFERENCES'" }],
          expectation:
            "ALTER TABLE `users` CHANGE `status` `status` VARCHAR(255) DEFAULT 'REFERENCES';",
        },
        {
          title: 'should extract the REFERENCES clause after a DEFAULT value containing REFERENCES',
          arguments: [
            'users',
            { status: "VARCHAR(255) DEFAULT 'REFERENCES' REFERENCES levels (id)" },
          ],
          expectation: 'ALTER TABLE `users` ADD FOREIGN KEY (`status`) REFERENCES levels (id);',
        },
        {
          title:
            'should extract the REFERENCES clause after an ENUM value with an escaped quote and REFERENCES',
          arguments: ['users', { status: "ENUM('it\\'s REFERENCES') REFERENCES levels (id)" }],
          expectation: 'ALTER TABLE `users` ADD FOREIGN KEY (`status`) REFERENCES levels (id);',
        },
        {
          title: 'should treat actual REFERENCES keyword as a foreign key',
          arguments: [
            'users',
            { level_id: 'INTEGER REFERENCES `levels` (`id`) ON DELETE CASCADE ON UPDATE CASCADE' },
          ],
          expectation:
            'ALTER TABLE `users` ADD FOREIGN KEY (`level_id`) REFERENCES `levels` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;',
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
