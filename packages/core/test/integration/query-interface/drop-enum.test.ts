import { DataTypes } from '@sequelize/core';
import type { PostgresQueryInterface } from '@sequelize/postgres';
import { expect } from 'chai';
import { sequelize } from '../support.js';

const queryInterface = sequelize.queryInterface as PostgresQueryInterface;

describe('QueryInterface#dropEnum', () => {
  if (!sequelize.dialect.supports.dataTypes.ENUM.namedType) {
    return;
  }

  it('should be able to drop the specified enum', async () => {
    await queryInterface.createTable('menus', {
      structuretype: DataTypes.ENUM('menus', 'submenu', 'routine'),
      sequence: DataTypes.INTEGER,
      name: DataTypes.STRING,
    });

    await queryInterface.removeColumn('menus', 'structuretype');
    const enumList0 = await queryInterface.pgListEnums('menus');
    expect(enumList0).to.have.lengthOf(1);
    expect(enumList0[0]).to.have.property('enum_name').and.to.equal('enum_menus_structuretype');
    await queryInterface.dropEnum('enum_menus_structuretype');
    const enumList = await queryInterface.pgListEnums('menus');
    expect(enumList).to.be.an('array');
    expect(enumList).to.have.lengthOf(0);
  });
});
