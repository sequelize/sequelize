'use strict';

const Support = require('../../../support');

const expectsql = Support.expectsql;
const current = Support.sequelize;
const { DataTypes, Op } = require('@sequelize/core');
const { MsSqlDialect } = require('@sequelize/mssql');
const { MsSqlQueryGenerator: QueryGenerator } = require('@sequelize/mssql');
const { Sequelize } = require('@sequelize/core');
const expect = require('chai').expect;

if (current.dialect.name === 'mssql') {
  describe('[MSSQL Specific] QueryGenerator', () => {
    before(function () {
      this.queryGenerator = new QueryGenerator(this.sequelize.dialect);
    });

    it('upsertQuery with falsey values', function () {
      const testTable = this.sequelize.define(
        'test_table',
        {
          Name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
          Age: {
            type: DataTypes.INTEGER,
          },
          IsOnline: {
            type: DataTypes.BOOLEAN,
            primaryKey: true,
          },
        },
        {
          freezeTableName: true,
          timestamps: false,
        },
      );

      const insertValues = {
        Name: 'Charlie',
        Age: 24,
        IsOnline: false,
      };

      const updateValues = {
        Age: 24,
      };

      const whereValues = [
        {
          Name: 'Charlie',
          IsOnline: false,
        },
      ];

      const where = {
        [Op.or]: whereValues,
      };

      // the main purpose of this test is to validate this does not throw
      expectsql(
        this.queryGenerator.upsertQuery('test_table', updateValues, insertValues, where, testTable),
        {
          mssql:
            "MERGE INTO [test_table] WITH(HOLDLOCK) AS [test_table_target] USING (VALUES(24)) AS [test_table_source]([Age]) ON [test_table_target].[Name] = [test_table_source].[Name] AND [test_table_target].[IsOnline] = [test_table_source].[IsOnline] WHEN MATCHED THEN UPDATE SET [test_table_target].[Name] = N'Charlie', [test_table_target].[Age] = 24, [test_table_target].[IsOnline] = 0 WHEN NOT MATCHED THEN INSERT ([Age]) VALUES(24) OUTPUT $action, INSERTED.*;",
        },
      );
    });

    it('addColumnQuery', function () {
      expectsql(
        this.queryGenerator.addColumnQuery('myTable', 'myColumn', { type: 'VARCHAR(255)' }),
        {
          mssql: 'ALTER TABLE [myTable] ADD [myColumn] VARCHAR(255) NULL;',
        },
      );
    });

    it('addColumnQuery with comment', function () {
      expectsql(
        this.queryGenerator.addColumnQuery('myTable', 'myColumn', {
          type: 'VARCHAR(255)',
          comment: 'This is a comment',
        }),
        {
          mssql: `ALTER TABLE [myTable] ADD [myColumn] VARCHAR(255) NULL;
            IF EXISTS (SELECT 1 FROM sys.fn_listextendedproperty(N'MS_Description', N'SCHEMA', N'dbo', N'TABLE', N'myTable', N'COLUMN', N'myColumn'))
            EXEC sys.sp_updateextendedproperty N'MS_Description', N'This is a comment', N'SCHEMA', N'dbo', N'TABLE', N'myTable', N'COLUMN', N'myColumn';
            ELSE EXEC sys.sp_addextendedproperty N'MS_Description', N'This is a comment', N'SCHEMA', N'dbo', N'TABLE', N'myTable', N'COLUMN', N'myColumn';`,
        },
      );
    });

    describe('useUnicodeStrings', () => {
      it('defaults to true', () => {
        expect(current.dialect.useUnicodeStrings).to.equal(true);
      });

      it('can be disabled through the dialect options', () => {
        const sequelize = new Sequelize({ dialect: MsSqlDialect, useUnicodeStrings: false });

        expect(sequelize.dialect.useUnicodeStrings).to.equal(false);
      });

      it('can be enabled through the dialect options', () => {
        const sequelize = new Sequelize({ dialect: MsSqlDialect, useUnicodeStrings: true });

        expect(sequelize.dialect.useUnicodeStrings).to.equal(true);
      });
    });

    describe('escapeString', () => {
      it('escapes strings as Unicode literals by default', () => {
        expect(current.dialect.escapeString("O'Reilly")).to.equal("N'O''Reilly'");
      });

      it('escapes strings as non-Unicode literals when useUnicodeStrings is disabled', () => {
        const sequelize = new Sequelize({ dialect: MsSqlDialect, useUnicodeStrings: false });

        expect(sequelize.dialect.escapeString("O'Reilly")).to.equal("'O''Reilly'");
      });
    });
  });
}
