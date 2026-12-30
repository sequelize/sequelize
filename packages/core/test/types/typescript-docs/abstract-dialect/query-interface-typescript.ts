/* eslint-disable no-await-in-loop */
import type { ModelStatic } from '@sequelize/core';
import { sequelize } from '../_setup.js';

const { queryInterface } = sequelize;

export async function describeTable() {
  // #region describe-table
  const columns = await queryInterface.describeTable('Users');

  columns.name.type; // 'VARCHAR(255)', or 'CHARACTER VARYING(255)' for PostgreSQL
  columns.name.allowNull; // true
  columns.name.defaultValue; // null
  // #endregion describe-table
}

export async function addConstraint() {
  // #region unique
  await queryInterface.addConstraint('Users', {
    fields: ['email'],
    type: 'UNIQUE',
    name: 'custom_unique_constraint_name',
  });
  // #endregion unique

  // #region check
  await queryInterface.addConstraint('Users', {
    fields: ['roles'],
    type: 'CHECK',
    where: {
      roles: ['user', 'admin', 'moderator', 'guest'],
    },
  });
  // #endregion check

  // #region default
  await queryInterface.addConstraint('Users', {
    fields: ['roles'],
    type: 'DEFAULT',
    defaultValue: 'guest',
  });
  // #endregion default

  // #region primary-key
  await queryInterface.addConstraint('Users', {
    fields: ['username'],
    type: 'PRIMARY KEY',
    name: 'custom_primary_constraint_name',
  });
  // #endregion primary-key

  // #region composite-primary-key
  await queryInterface.addConstraint('Users', {
    fields: ['first_name', 'last_name'],
    type: 'PRIMARY KEY',
    name: 'custom_primary_constraint_name',
  });
  // #endregion composite-primary-key

  // #region foreign-key
  await queryInterface.addConstraint('Posts', {
    fields: ['username'],
    type: 'FOREIGN KEY',
    name: 'custom_fkey_constraint_name',
    // Required field
    references: {
      table: 'target_table_name',
      field: 'target_column_name',
    },
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });
  // #endregion foreign-key

  // #region composite-foreign-key
  await queryInterface.addConstraint('TableName', {
    fields: ['source_column_name', 'other_source_column_name'],
    type: 'FOREIGN KEY',
    name: 'custom_fkey_constraint_name',
    // Required field
    references: {
      table: 'target_table_name',
      fields: ['target_column_name', 'other_target_column_name'],
    },
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });
  // #endregion composite-foreign-key
}

export async function withoutForeignKeyChecks(models: ModelStatic[]) {
  // #region without-foreign-key-checks
  await queryInterface.withoutForeignKeyChecks(async connection => {
    for (const model of models) {
      await model.truncate({ connection });
    }
  });
  // #endregion without-foreign-key-checks
}

export async function bulkInsert() {
  // #region bulk-insert
  await queryInterface.bulkInsert('roles', [
    {
      label: 'user',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      label: 'admin',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]);
  // #endregion bulk-insert
}
