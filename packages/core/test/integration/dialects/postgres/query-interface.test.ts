import { DataTypes, Op, QueryTypes } from '@sequelize/core';
import { expect } from 'chai';
import uniq from 'lodash/uniq.js';
import { getTestDialect, sequelize } from '../../support.js';

const dialect = getTestDialect();

if (dialect.startsWith('postgres')) {
  describe('[POSTGRES Specific] QueryInterface', () => {
    const { queryInterface } = sequelize;

    describe('fetchDatabaseVersion', () => {
      it('reports version', async () => {
        const res = await queryInterface.fetchDatabaseVersion();
        // check that result matches the expected version number format. example 9.5.4
        expect(res).to.match(/\d\.\d/);
      });
    });

    describe('renameFunction', () => {
      beforeEach(async () => {
        // ensure the function names we'll use don't exist before we start.
        // then setup our function to rename
        await queryInterface.dropFunction('rftest1', []).catch(() => {});

        await queryInterface.dropFunction('rftest2', []).catch(() => {});

        await queryInterface.createFunction(
          'rftest1',
          [],
          'varchar',
          'plpgsql',
          "return 'testreturn';",
        );
      });

      it('renames a function', async () => {
        await queryInterface.renameFunction('rftest1', [], 'rftest2');
        const res = await sequelize.query<{ rftest2: string }>('select rftest2();', {
          type: QueryTypes.SELECT,
        });
        expect(res[0].rftest2).to.be.eql('testreturn');
      });
    });

    describe('createFunction', () => {
      beforeEach(async () => {
        // make sure we don't have a pre-existing function called create_job
        // this is needed to cover the edge case of afterEach not getting called because of an unexpected issue or stopage with the
        // test suite causing a failure of afterEach's cleanup to be called.
        await queryInterface
          .dropFunction('create_job', [{ type: 'varchar', name: 'test' }])
          // suppress errors here. if create_job doesn't exist thats ok.
          .catch(() => {});
      });

      after(async () => {
        // cleanup
        await queryInterface
          .dropFunction('create_job', [{ type: 'varchar', name: 'test' }])
          // suppress errors here. if create_job doesn't exist thats ok.
          .catch(() => {});
      });

      it('creates a stored procedure', async () => {
        const body = 'return test;';

        // make our call to create a function
        await queryInterface.createFunction(
          'create_job',
          [{ type: 'varchar', name: 'test' }],
          'varchar',
          'plpgsql',
          body,
        );
        // validate
        const res = await sequelize.query<{ create_job: string }>("select create_job('test');", {
          type: QueryTypes.SELECT,
        });
        expect(res[0].create_job).to.be.eql('test');
      });

      it('treats options as optional', async () => {
        const body = 'return test;';

        // run with null options parameter
        await queryInterface.createFunction(
          'create_job',
          [{ type: 'varchar', name: 'test' }],
          'varchar',
          'plpgsql',
          body,
          // @ts-expect-error -- testing that null is accepted
          null,
        );
        // validate
        const res = await sequelize.query<{ create_job: string }>("select create_job('test');", {
          type: QueryTypes.SELECT,
        });
        expect(res[0].create_job).to.be.eql('test');
      });

      it('creates a function written in the sql language', async () => {
        // sql functions have no BEGIN ... END block, unlike plpgsql functions
        await queryInterface.createFunction(
          'create_job',
          [{ type: 'varchar', name: 'test' }],
          'varchar',
          'sql',
          'select upper(test);',
          [],
        );

        const res = await sequelize.query<{ create_job: string }>("select create_job('abc');", {
          type: QueryTypes.SELECT,
        });
        expect(res[0].create_job).to.equal('ABC');
      });

      it('produces an error when missing expected parameters', async () => {
        const body = 'return 1;';

        await Promise.all([
          // requires functionName
          expect(
            // @ts-expect-error -- testing an invalid value
            queryInterface.createFunction(null, [{ name: 'test' }], 'integer', 'plpgsql', body),
          ).to.be.rejectedWith(
            /createFunction missing some parameters. Did you pass functionName, returnType, language and body/,
          ),

          // requires Parameters array
          expect(
            // @ts-expect-error -- testing an invalid value
            queryInterface.createFunction('create_job', null, 'integer', 'plpgsql', body),
          ).to.be.rejectedWith(/function parameters array required/),

          // requires returnType
          expect(
            queryInterface.createFunction(
              'create_job',
              [{ type: 'varchar', name: 'test' }],
              // @ts-expect-error -- testing an invalid value
              null,
              'plpgsql',
              body,
            ),
          ).to.be.rejectedWith(
            /createFunction missing some parameters. Did you pass functionName, returnType, language and body/,
          ),

          // requires type in parameter array
          expect(
            queryInterface.createFunction(
              'create_job',
              // @ts-expect-error -- testing an invalid value
              [{ name: 'test' }],
              'integer',
              'plpgsql',
              body,
            ),
          ).to.be.rejectedWith(/function or trigger used with a parameter without any type/),

          // requires language
          expect(
            queryInterface.createFunction(
              'create_job',
              [{ type: 'varchar', name: 'test' }],
              'varchar',
              // @ts-expect-error -- testing an invalid value
              null,
              body,
            ),
          ).to.be.rejectedWith(
            /createFunction missing some parameters. Did you pass functionName, returnType, language and body/,
          ),

          // requires body
          expect(
            queryInterface.createFunction(
              'create_job',
              [{ type: 'varchar', name: 'test' }],
              'varchar',
              'plpgsql',
              // @ts-expect-error -- testing an invalid value
              null,
            ),
          ).to.be.rejectedWith(
            /createFunction missing some parameters. Did you pass functionName, returnType, language and body/,
          ),
        ]);
      });

      it('overrides a function', async () => {
        const first_body = "return 'first';";
        const second_body = "return 'second';";

        // create function
        await queryInterface.createFunction(
          'create_job',
          [{ type: 'varchar', name: 'test' }],
          'varchar',
          'plpgsql',
          first_body,
        );
        // override
        await queryInterface.createFunction(
          'create_job',
          [{ type: 'varchar', name: 'test' }],
          'varchar',
          'plpgsql',
          second_body,
          [],
          { force: true },
        );
        // validate
        const res = await sequelize.query<{ create_job: string }>("select create_job('abc');", {
          type: QueryTypes.SELECT,
        });
        expect(res[0].create_job).to.be.eql('second');
      });

      it('produces an error when options.variables is missing expected parameters', async () => {
        const body = 'return 1;';
        await expect(
          queryInterface.createFunction('test_func', [], 'integer', 'plpgsql', body, [], {
            // @ts-expect-error -- testing an invalid value
            variables: 100,
          }),
        ).to.be.rejectedWith(/expandFunctionVariableList: function variables must be an array/);

        await expect(
          queryInterface.createFunction('test_func', [], 'integer', 'plpgsql', body, [], {
            // @ts-expect-error -- testing an invalid value
            variables: [{ name: 'myVar' }],
          }),
        ).to.be.rejectedWith(/function variable must have a name and type/);

        await expect(
          queryInterface.createFunction('test_func', [], 'integer', 'plpgsql', body, [], {
            // @ts-expect-error -- testing an invalid value
            variables: [{ type: 'integer' }],
          }),
        ).to.be.rejectedWith(/function variable must have a name and type/);
      });

      it('uses declared variables', async () => {
        await sequelize.query('DROP FUNCTION IF EXISTS add_one;');

        const body = 'RETURN myVar + 1;';
        const options = { variables: [{ type: 'integer', name: 'myVar', default: 100 }] };
        await queryInterface.createFunction('add_one', [], 'integer', 'plpgsql', body, [], options);
        const res = await sequelize.query<{ add_one: number }>('select add_one();', {
          type: QueryTypes.SELECT,
        });
        expect(res[0].add_one).to.be.eql(101);
      });
    });

    describe('dropFunction', () => {
      beforeEach(async () => {
        const body = 'return test;';

        // make sure we have a droptest function in place.
        await queryInterface
          .createFunction(
            'droptest',
            [{ type: 'varchar', name: 'test' }],
            'varchar',
            'plpgsql',
            body,
          )
          // suppress errors.. this could fail if the function is already there.. thats ok.
          .catch(() => {});
      });

      it('can drop a function', async () => {
        // call drop function
        await queryInterface.dropFunction('droptest', [{ type: 'varchar', name: 'test' }]);
        await expect(
          // now call the function we attempted to drop.. if dropFunction worked as expect it should produce an error.
          sequelize.query("select droptest('test');", {
            type: QueryTypes.SELECT,
          }),
          // test that we did get the expected error indicating that droptest was properly removed.
        ).to.be.rejectedWith(/.*function droptest.* does not exist/);
      });

      it('produces an error when missing expected parameters', async () => {
        await Promise.all([
          // @ts-expect-error -- testing an invalid value
          expect(queryInterface.dropFunction()).to.be.rejectedWith(/.*requires functionName/),

          // @ts-expect-error -- testing an invalid value
          expect(queryInterface.dropFunction('droptest')).to.be.rejectedWith(
            /.*function parameters array required/,
          ),

          // @ts-expect-error -- testing an invalid value
          expect(queryInterface.dropFunction('droptest', [{ name: 'test' }])).to.be.rejectedWith(
            /.*function or trigger used with a parameter without any type/,
          ),
        ]);
      });
    });

    describe('indexes', () => {
      beforeEach(async () => {
        await queryInterface.dropTable('Group');

        await queryInterface.createTable('Group', {
          username: DataTypes.STRING,
          isAdmin: DataTypes.BOOLEAN,
          from: DataTypes.STRING,
        });
      });

      it('supports newlines', async () => {
        await queryInterface.addIndex('Group', {
          name: 'group_username_case',
          fields: [
            sequelize.literal(`(
            CASE "username"
              WHEN 'foo' THEN 'bar'
              ELSE 'baz'
            END
          )`),
          ],
        });

        const indexes = await queryInterface.showIndex('Group');
        const indexColumns = uniq(indexes.map(index => index.name));

        expect(indexColumns).to.include('group_username_case');
      });

      it('adds, reads and removes a named functional index to the table', async () => {
        await queryInterface.addIndex('Group', {
          name: 'group_username_lower',
          fields: [sequelize.fn('lower', sequelize.col('username'))],
        });

        const indexes0 = await queryInterface.showIndex('Group');
        const indexColumns0 = uniq(indexes0.map(index => index.name));

        expect(indexColumns0).to.include('group_username_lower');
        await queryInterface.removeIndex('Group', 'group_username_lower');
        const indexes = await queryInterface.showIndex('Group');
        const indexColumns = uniq(indexes.map(index => index.name));
        expect(indexColumns).to.be.empty;
      });
    });

    describe('showConstraints', () => {
      it('shows a foreign key that references a table in another schema', async () => {
        const levels = { tableName: 'levels', schema: 'archive' };
        await queryInterface.createSchema('archive');
        await queryInterface.createTable(levels, {
          id: { type: DataTypes.INTEGER, primaryKey: true },
        });
        await queryInterface.createTable('actors', { level_id: DataTypes.INTEGER });
        await queryInterface.addConstraint('actors', {
          name: 'actors_level_fk',
          type: 'FOREIGN KEY',
          fields: ['level_id'],
          references: { table: levels, field: 'id' },
        });

        const foreignKeys = await queryInterface.showConstraints('actors', {
          constraintType: 'FOREIGN KEY',
        });

        expect(foreignKeys).to.deep.equal([
          {
            constraintCatalog: 'sequelize_test',
            constraintSchema: 'public',
            constraintName: 'actors_level_fk',
            constraintType: 'FOREIGN KEY',
            tableCatalog: 'sequelize_test',
            tableSchema: 'public',
            tableName: 'actors',
            columnNames: ['level_id'],
            referencedTableSchema: 'archive',
            referencedTableName: 'levels',
            referencedColumnNames: ['id'],
            deleteAction: 'NO ACTION',
            updateAction: 'NO ACTION',
            deferrable: 'INITIALLY_IMMEDIATE',
          },
        ]);
      });

      it('only shows the columns of the given table when another table has a constraint with the same name', async () => {
        await queryInterface.createTable('levels', {
          id: { type: DataTypes.INTEGER, primaryKey: true },
        });
        await queryInterface.createTable('tags', {
          id: { type: DataTypes.INTEGER, primaryKey: true },
        });
        await queryInterface.createTable('actors', { level_id: DataTypes.INTEGER });
        await queryInterface.createTable('roles', { tag_id: DataTypes.INTEGER });
        await queryInterface.addConstraint('actors', {
          name: 'shared_fk',
          type: 'FOREIGN KEY',
          fields: ['level_id'],
          references: { table: 'levels', field: 'id' },
        });
        await queryInterface.addConstraint('roles', {
          name: 'shared_fk',
          type: 'FOREIGN KEY',
          fields: ['tag_id'],
          references: { table: 'tags', field: 'id' },
        });

        const [foreignKey, ...others] = await queryInterface.showConstraints('actors', {
          constraintType: 'FOREIGN KEY',
        });

        expect(others).to.be.empty;
        expect(foreignKey.columnNames).to.deep.equal(['level_id']);
        expect(foreignKey.referencedTableName).to.equal('levels');
        expect(foreignKey.referencedColumnNames).to.deep.equal(['id']);
      });

      it('shows the definition of a CHECK constraint on a table whose name needs quoting', async () => {
        await queryInterface.createTable('Actors', { age: DataTypes.INTEGER });
        await queryInterface.addConstraint('Actors', {
          name: 'actors_age_check',
          type: 'CHECK',
          fields: ['age'],
          where: { age: { [Op.gt]: 10 } },
        });

        const constraints = await queryInterface.showConstraints('Actors', {
          constraintName: 'actors_age_check',
        });

        expect(constraints).to.have.length(1);
        expect(constraints[0].definition).to.equal('(age > 10)');
      });
    });
  });
}
