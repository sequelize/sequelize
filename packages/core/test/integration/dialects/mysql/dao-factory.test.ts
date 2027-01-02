import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { getTestDialect, rand, sequelize } from '../../support.js';

const dialect = getTestDialect();

if (dialect === 'mysql' || dialect === 'mariadb') {
  describe('[MySQL and MariaDB Specific] DAOFactory', () => {
    describe('constructor', () => {
      it('handles extended attributes (unique)', () => {
        const User = sequelize.define(
          `User${rand()}`,
          {
            username: { type: DataTypes.STRING, unique: true },
          },
          { timestamps: false },
        );

        expect(sequelize.queryGenerator.attributesToSql(User.getAttributes())).to.deep.equal({
          // note: UNIQUE is not specified here because it is only specified if the option passed to attributesToSql is
          //  'unique: true'.
          // Model.init normalizes the 'unique' to ensure a consistent index, and createTableQuery handles adding
          //  a named UNIQUE constraint
          username: 'VARCHAR(255)',
          id: 'INTEGER NOT NULL auto_increment PRIMARY KEY',
        });
      });

      it('handles extended attributes (default)', () => {
        const User = sequelize.define(
          `User${rand()}`,
          {
            username: { type: DataTypes.STRING, defaultValue: 'foo' },
          },
          { timestamps: false },
        );
        expect(sequelize.queryGenerator.attributesToSql(User.getAttributes())).to.deep.equal({
          username: "VARCHAR(255) DEFAULT 'foo'",
          id: 'INTEGER NOT NULL auto_increment PRIMARY KEY',
        });
      });

      it('handles extended attributes (null)', () => {
        const User = sequelize.define(
          `User${rand()}`,
          {
            username: { type: DataTypes.STRING, allowNull: false },
          },
          { timestamps: false },
        );
        expect(sequelize.queryGenerator.attributesToSql(User.getAttributes())).to.deep.equal({
          username: 'VARCHAR(255) NOT NULL',
          id: 'INTEGER NOT NULL auto_increment PRIMARY KEY',
        });
      });

      it('handles extended attributes (primaryKey)', () => {
        const User = sequelize.define(
          `User${rand()}`,
          {
            username: { type: DataTypes.STRING, primaryKey: true },
          },
          { timestamps: false },
        );
        expect(sequelize.queryGenerator.attributesToSql(User.getAttributes())).to.deep.equal({
          username: 'VARCHAR(255) PRIMARY KEY',
        });
      });

      it('adds timestamps', () => {
        const User1 = sequelize.define(`User${rand()}`, {});

        const User2 = sequelize.define(`User${rand()}`, {}, { timestamps: true });

        expect(sequelize.queryGenerator.attributesToSql(User1.getAttributes())).to.deep.equal({
          id: 'INTEGER NOT NULL auto_increment PRIMARY KEY',
          updatedAt: 'DATETIME(6) NOT NULL',
          createdAt: 'DATETIME(6) NOT NULL',
        });
        expect(sequelize.queryGenerator.attributesToSql(User2.getAttributes())).to.deep.equal({
          id: 'INTEGER NOT NULL auto_increment PRIMARY KEY',
          updatedAt: 'DATETIME(6) NOT NULL',
          createdAt: 'DATETIME(6) NOT NULL',
        });
      });

      it('adds deletedAt if paranoid', () => {
        const User = sequelize.define(`User${rand()}`, {}, { paranoid: true });
        expect(sequelize.queryGenerator.attributesToSql(User.getAttributes())).to.deep.equal({
          id: 'INTEGER NOT NULL auto_increment PRIMARY KEY',
          deletedAt: 'DATETIME(6) NULL',
          updatedAt: 'DATETIME(6) NOT NULL',
          createdAt: 'DATETIME(6) NOT NULL',
        });
      });

      it('underscores timestamps if underscored', () => {
        const User = sequelize.define(`User${rand()}`, {}, { paranoid: true, underscored: true });
        expect(sequelize.queryGenerator.attributesToSql(User.getAttributes())).to.deep.equal({
          id: 'INTEGER NOT NULL auto_increment PRIMARY KEY',
          deleted_at: 'DATETIME(6) NULL',
          updated_at: 'DATETIME(6) NOT NULL',
          created_at: 'DATETIME(6) NOT NULL',
        });
      });

      it('omits text fields with defaultValues', () => {
        const User = sequelize.define(`User${rand()}`, {
          name: { type: DataTypes.TEXT, defaultValue: 'helloworld' },
        });
        expect(User.getAttributes().name.type.toString()).to.equal('TEXT');
      });

      it('omits blobs fields with defaultValues', () => {
        const User = sequelize.define(`User${rand()}`, {
          name: { type: DataTypes.STRING.BINARY, defaultValue: 'helloworld' },
        });
        expect(User.getAttributes().name.type.toString()).to.equal('VARCHAR(255) BINARY');
      });
    });

    describe('primaryKeys', () => {
      it('determines the correct primaryKeys', () => {
        const User = sequelize.define(`User${rand()}`, {
          foo: { type: DataTypes.STRING, primaryKey: true },
          bar: DataTypes.STRING,
        });
        expect(sequelize.queryGenerator.attributesToSql(User.primaryKeys)).to.deep.equal({
          foo: 'VARCHAR(255) PRIMARY KEY',
        });
      });
    });
  });
}
