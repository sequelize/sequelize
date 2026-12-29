import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { sequelize } from '../support';

const queryInterface = sequelize.queryInterface;

describe('QueryInterface#createTable', () => {
  it('applies the default value and nullability of enum and boolean columns', async () => {
    await queryInterface.createTable('tasks', {
      id: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false },
      status: {
        type: DataTypes.ENUM(['pending', 'complete']),
        allowNull: false,
        defaultValue: 'pending',
      },
      urgent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    });

    await queryInterface.insert(null, 'tasks', { id: 1 });

    const Task = sequelize.define(
      'Task',
      {
        id: { type: DataTypes.INTEGER, primaryKey: true },
        status: DataTypes.ENUM(['pending', 'complete']),
        urgent: DataTypes.BOOLEAN,
      },
      { tableName: 'tasks', timestamps: false },
    );

    const task = await Task.findOne({ rejectOnEmpty: true });
    expect(task.toJSON()).to.deep.equal({ id: 1, status: 'pending', urgent: true });

    const description = await queryInterface.describeTable('tasks');
    expect(description.status.allowNull).to.equal(false);
    expect(description.urgent.allowNull).to.equal(false);
  });
});
