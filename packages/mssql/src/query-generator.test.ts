import type { ShowConstraintsQueryOptions } from '@sequelize/core';
import { Sequelize } from '@sequelize/core';
import { MsSqlDialect } from '@sequelize/mssql';
import { expect } from 'chai';

describe('MsSqlQueryGenerator#showConstraintsQuery', () => {
  const queryGenerator = new Sequelize({ dialect: MsSqlDialect }).queryGenerator;
  const catalogViews = [
    'sys.key_constraints',
    'sys.check_constraints',
    'sys.default_constraints',
    'sys.foreign_keys',
  ];

  function getCatalogViews(options?: ShowConstraintsQueryOptions): string[] {
    const sql = queryGenerator.showConstraintsQuery('myTable', options);

    return catalogViews.filter(view => sql.includes(`FROM ${view} `));
  }

  it('reads every catalog view when no constraint type is specified', () => {
    expect(getCatalogViews()).to.deep.eq(catalogViews);
  });

  it('only reads the catalog view of the specified constraint type', () => {
    expect(getCatalogViews({ constraintType: 'PRIMARY KEY' })).to.deep.eq(['sys.key_constraints']);
    expect(getCatalogViews({ constraintType: 'UNIQUE' })).to.deep.eq(['sys.key_constraints']);
    expect(getCatalogViews({ constraintType: 'CHECK' })).to.deep.eq(['sys.check_constraints']);
    expect(getCatalogViews({ constraintType: 'DEFAULT' })).to.deep.eq(['sys.default_constraints']);
    expect(getCatalogViews({ constraintType: 'FOREIGN KEY' })).to.deep.eq(['sys.foreign_keys']);
  });

  it('types the empty column name of check constraints as text', () => {
    const sql = queryGenerator.showConstraintsQuery('myTable', {
      constraintType: 'CHECK',
      columnName: 'age',
    });

    expect(sql).to.include('CAST(null AS sysname) AS columnNames');
  });
});
