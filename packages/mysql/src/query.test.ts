import { DataTypes, QueryTypes, Sequelize } from '@sequelize/core';
import { MySqlDialect, MySqlQuery } from '@sequelize/mysql';
import { expect } from 'chai';

class ResultSetHeader {
  declare insertId: number;
  declare affectedRows: number;
  declare info: string;
}

describe('MySqlQuery#formatResults', () => {
  const sequelize = new Sequelize({ dialect: MySqlDialect });

  const User = sequelize.define(
    'User',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      name: DataTypes.STRING,
    },
    { timestamps: false },
  );

  function insert(options: Record<string, unknown>, affectedRows: number, info = '') {
    const query = new MySqlQuery({}, sequelize, {
      type: QueryTypes.INSERT,
      model: User,
      plain: false,
      raw: false,
      ...options,
    });

    return query.formatResults(
      Object.assign(new ResultSetHeader(), { insertId: 10, affectedRows, info }),
    );
  }

  it('synthesises a contiguous id range for a plain bulkCreate', () => {
    expect(insert({}, 3)).to.deep.equal([[{ id: 10 }, { id: 11 }, { id: 12 }], 3]);
  });

  describe('with updateOnDuplicate', () => {
    const options = { updateOnDuplicate: ['name'] };

    it('synthesises the id range when every record was inserted', () => {
      expect(insert(options, 3, 'Records: 3  Duplicates: 0  Warnings: 0')).to.deep.equal([
        [{ id: 10 }, { id: 11 }, { id: 12 }],
        3,
      ]);
      expect(insert(options, 1)).to.deep.equal([[{ id: 10 }], 1]);
    });

    it('returns the raw insertId when a row was updated', () => {
      expect(insert(options, 4, 'Records: 3  Duplicates: 1  Warnings: 0')).to.deep.equal([10, 4]);
      expect(insert(options, 2)).to.deep.equal([10, 2]);
    });

    it('returns the raw insertId when an existing row already had the same values', () => {
      expect(insert(options, 2, 'Records: 3  Duplicates: 0  Warnings: 0')).to.deep.equal([10, 2]);
      expect(insert(options, 0)).to.deep.equal([10, 0]);
    });

    it('returns the raw insertId when one row was updated and another one was unchanged', () => {
      expect(insert(options, 2, 'Records: 2  Duplicates: 1  Warnings: 0')).to.deep.equal([10, 2]);
    });
  });
});
