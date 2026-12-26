import type { ModelStatic } from '@sequelize/core';
import {
  DatabaseError,
  DataTypes,
  ForeignKeyConstraintError,
  Sequelize,
  UniqueConstraintError,
} from '@sequelize/core';
import { OracleDialect, OracleQuery } from '@sequelize/oracle';
import { expect } from 'chai';

describe('OracleQuery#formatError', () => {
  const sequelize = new Sequelize({ dialect: OracleDialect });

  const User = sequelize.define('User', {
    email: { type: DataTypes.STRING, unique: true },
    username: {
      type: DataTypes.STRING,
      unique: { name: 'username_unique', msg: 'This username is taken' },
    },
    country: { type: DataTypes.STRING, unique: 'country_phone' },
    phone: { type: DataTypes.STRING, unique: 'country_phone' },
  });

  function formatError(driverError: Error, model?: ModelStatic) {
    const query = new OracleQuery({}, sequelize, { model: model!, plain: false, raw: false });

    return query.formatError(driverError);
  }

  function formatUniqueError(constraint: string, model?: ModelStatic) {
    return formatError(
      new Error(`ORA-00001: unique constraint (SEQUELIZE.${constraint}) violated`),
      model,
    ) as UniqueConstraintError;
  }

  describe('unique constraints', () => {
    it('returns a UniqueConstraintError with the column of the constraint', () => {
      const driverError = new Error(
        'ORA-00001: unique constraint (SEQUELIZE.users_email_unique) violated',
      );
      const error = formatError(driverError, User) as UniqueConstraintError;

      expect(error).to.be.instanceOf(UniqueConstraintError);
      expect(error.cause).to.eq(driverError);
      expect(error.message).to.eq('Validation error');
      expect(error.fields).to.deep.eq(['email']);
      expect(error.errors).to.have.length(1);
      expect(error.errors[0]).to.include({
        message: 'email must be unique',
        type: 'unique violation',
        path: 'email',
        value: null,
      });
    });

    it('supports errors that also include the table, the columns and the existing row', () => {
      const error = formatError(
        new Error(
          'ORA-00001: unique constraint (SEQUELIZE.users_email_unique) violated on table SEQUELIZE.users columns (email)\nORA-03301: (ORA-00001 details) row with column values (email:zoe@example.com) already exists',
        ),
        User,
      ) as UniqueConstraintError;

      expect(error).to.be.instanceOf(UniqueConstraintError);
      expect(error.fields).to.deep.eq(['email']);
    });

    it('returns an error for each column of a composite constraint', () => {
      const error = formatUniqueError('country_phone', User);

      expect(error.fields).to.deep.eq(['country', 'phone']);
      expect(error.errors.map(item => item.message)).to.deep.eq([
        'country must be unique',
        'phone must be unique',
      ]);
    });

    it('ignores the case of the constraint name', () => {
      expect(formatUniqueError('USERS_EMAIL_UNIQUE', User).fields).to.deep.eq(['email']);
    });

    it('uses the custom message of the constraint', () => {
      expect(formatUniqueError('username_unique', User).message).to.eq('This username is taken');
    });

    it('has no columns if the constraint is unknown or the query has no model', () => {
      for (const error of [
        formatUniqueError('other_unique', User),
        formatUniqueError('users_email_unique'),
      ]) {
        expect(error).to.be.instanceOf(UniqueConstraintError);
        expect(error.message).to.eq('Validation error');
        expect(error.fields).to.deep.eq([]);
        expect(error.errors).to.deep.eq([]);
      }
    });
  });

  it('returns a ForeignKeyConstraintError with the constraint name, without its schema', () => {
    for (const message of [
      'ORA-02291: integrity constraint (SEQUELIZE.tasks_user_id_fk) violated - parent key not found',
      'ORA-02292: integrity constraint (SEQUELIZE.tasks_user_id_fk) violated - child record found',
    ]) {
      const driverError = new Error(message);
      const error = formatError(driverError) as ForeignKeyConstraintError;

      expect(error).to.be.instanceOf(ForeignKeyConstraintError);
      expect(error.cause).to.eq(driverError);
      expect(error.index).to.eq('tasks_user_id_fk');
    }
  });

  it('returns a DatabaseError for other errors', () => {
    const driverError = new Error('ORA-00942: table or view does not exist');
    const error = formatError(driverError);

    expect(error).to.have.property('constructor', DatabaseError);
    expect(error.message).to.eq(driverError.message);
    expect(error.cause).to.eq(driverError);
  });
});
