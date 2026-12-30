import { expectsql, sequelize } from '../../support.js';

describe('QueryGenerator#renameColumnQuery', () => {
  // TODO: remove this cast when renameColumnQuery is typed
  const queryGenerator: any = sequelize.queryGenerator;

  it('produces a query that renames a column', () => {
    expectsql(
      () => queryGenerator.renameColumnQuery('myTable', 'oldName', { newName: 'INTEGER' }),
      {
        default: 'ALTER TABLE [myTable] RENAME COLUMN [oldName] TO [newName];',
        oracle: 'ALTER TABLE "myTable" RENAME COLUMN "oldName" TO "newName"',
        mssql: `EXEC sp_rename N'[myTable].[oldName]', N'newName', 'COLUMN';`,
      },
    );
  });

  it('supports tables in a schema', () => {
    expectsql(
      () =>
        queryGenerator.renameColumnQuery({ tableName: 'myTable', schema: 'mySchema' }, 'oldName', {
          newName: 'INTEGER',
        }),
      {
        default: 'ALTER TABLE [mySchema].[myTable] RENAME COLUMN [oldName] TO [newName];',
        oracle: 'ALTER TABLE "mySchema"."myTable" RENAME COLUMN "oldName" TO "newName"',
        mssql: `EXEC sp_rename N'[mySchema].[myTable].[oldName]', N'newName', 'COLUMN';`,
        sqlite3: 'ALTER TABLE `mySchema.myTable` RENAME COLUMN `oldName` TO `newName`;',
      },
    );
  });

  it('escapes the names of the table and both columns', () => {
    expectsql(
      () =>
        queryGenerator.renameColumnQuery('my\'`"]Table', 'old\'`"]Name', {
          'new\'`"]Name': 'INTEGER',
        }),
      {
        default: `ALTER TABLE "my'\`""]Table" RENAME COLUMN "old'\`""]Name" TO "new'\`""]Name";`,
        oracle: `ALTER TABLE "my'\`""]Table" RENAME COLUMN "old'\`""]Name" TO "new'\`""]Name"`,
        'mariadb mysql sqlite3':
          'ALTER TABLE `my\'``"]Table` RENAME COLUMN `old\'``"]Name` TO `new\'``"]Name`;',
        mssql: `EXEC sp_rename N'[my''\`"]]Table].[old''\`"]]Name]', N'new''\`"]Name', 'COLUMN';`,
      },
    );
  });
});
