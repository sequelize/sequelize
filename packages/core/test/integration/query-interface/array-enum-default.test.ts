import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { sequelize } from '../support.js';

const queryInterface = sequelize.queryInterface;

describe('QueryInterface with default values on ARRAY(ENUM) columns', () => {
  if (!sequelize.dialect.supports.dataTypes.ARRAY) {
    return;
  }

  const type = DataTypes.ARRAY(DataTypes.ENUM(['foo', 'bar']));

  async function insertDefaults(tableName: string) {
    await sequelize.query(
      `INSERT INTO ${sequelize.queryGenerator.quoteTable(tableName)} DEFAULT VALUES`,
    );

    const Row = sequelize.define(
      'Row',
      { id: { type: DataTypes.INTEGER, primaryKey: true }, value: type },
      { tableName, timestamps: false },
    );
    const row = await Row.findOne({ rejectOnEmpty: true });

    return row.get('value');
  }

  const id = { type: DataTypes.INTEGER, primaryKey: true, defaultValue: 1 };

  it('applies the default value set by createTable', async () => {
    await queryInterface.createTable('users', { id, value: { type, defaultValue: ['foo'] } });
    await queryInterface.createTable('projects', { id, value: { type, defaultValue: ['bar'] } });

    expect(await insertDefaults('users')).to.deep.equal(['foo']);
    expect(await insertDefaults('projects')).to.deep.equal(['bar']);
  });

  it('applies the default value set by changeColumn', async () => {
    await queryInterface.createTable('users', { id, value: { type } });
    await queryInterface.changeColumn('users', 'value', { type, defaultValue: ['foo'] });

    expect(await insertDefaults('users')).to.deep.equal(['foo']);
  });
});
