import { DataTypes, UniqueConstraintError } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize } from '../support';

const driverErrors: Partial<Record<string, object>> = {
  mariadb: {
    errno: 1062,
    message:
      "(conn=1, no: 1062, SQLState: 23000) Duplicate entry 'John-Doe' for key 'full_name'\nsql: INSERT",
  },
  mssql: {
    message:
      "Violation of UNIQUE KEY constraint 'full_name'. Cannot insert duplicate key in object 'dbo.users'. The duplicate key value is (John, Doe).",
  },
  mysql: {
    errno: 1062,
    message: "Duplicate entry 'John-Doe' for key 'users.full_name'",
  },
  postgres: {
    code: '23505',
    message: 'duplicate key value violates unique constraint "full_name"',
    detail: 'Key ("firstName", "lastName")=(John, Doe) already exists.',
  },
  snowflake: {
    errno: 1062,
    message: "Duplicate entry 'John-Doe' for key 'full_name'",
  },
  sqlite3: {
    code: 'SQLITE_CONSTRAINT',
    message: 'SQLITE_CONSTRAINT: UNIQUE constraint failed: users.firstName, users.lastName',
  },
};

const driverError = driverErrors[sequelize.dialect.name];

if (driverError) {
  describe('UniqueConstraintError of a composite unique index', () => {
    const vars = beforeAll2(() => {
      const User = sequelize.define(
        'User',
        {
          firstName: DataTypes.STRING,
          lastName: DataTypes.STRING,
        },
        {
          indexes: [
            { name: 'last_name', unique: true, fields: ['lastName'], msg: 'Wrong index' },
            {
              name: 'full_name',
              unique: true,
              fields: ['firstName', 'lastName'],
              msg: 'This name is taken',
            },
          ],
        },
      );

      return { User };
    });

    function formatError(): UniqueConstraintError {
      const { Query } = sequelize.dialect;
      // @ts-expect-error -- the constructor of the abstract class is not callable, and no connection is needed
      const query = new Query({}, sequelize, {
        model: vars.User,
        instance: vars.User.build({ firstName: 'John', lastName: 'Doe' }),
      });

      return query.formatError(
        Object.assign(new Error('driver error'), driverError),
      ) as UniqueConstraintError;
    }

    it('uses the message of the index', () => {
      const error = formatError();

      expect(error).to.be.instanceOf(UniqueConstraintError);
      expect(error.message).to.equal('This name is taken');
    });

    it('has one item per column, in the order of the index', () => {
      const items = formatError().errors;

      expect(items.map(item => item.path)).to.deep.equal(['firstName', 'lastName']);
      expect(items[0].value).to.equal('John');
    });

    it('maps the columns to their value', () => {
      const { fields } = formatError();

      expect(Array.isArray(fields) ? fields : Object.entries(fields)).to.deep.equal(
        Array.isArray(fields)
          ? ['firstName', 'lastName']
          : [
              ['firstName', 'John'],
              ['lastName', 'Doe'],
            ],
      );
    });
  });

  describe('UniqueConstraintError of attributes with a custom column name', () => {
    const vars = beforeAll2(() => {
      const User = sequelize.define(
        'User',
        {
          givenName: { type: DataTypes.STRING, columnName: 'firstName' },
          familyName: { type: DataTypes.STRING, columnName: 'lastName' },
        },
        {
          indexes: [{ name: 'full_name', unique: true, fields: ['firstName', 'lastName'] }],
        },
      );

      return { User };
    });

    function formatError(): UniqueConstraintError {
      const { Query } = sequelize.dialect;
      // @ts-expect-error -- the constructor of the abstract class is not callable, and no connection is needed
      const query = new Query({}, sequelize, {
        model: vars.User,
        instance: vars.User.build({ givenName: 'John', familyName: 'Doe' }),
      });

      return query.formatError(
        Object.assign(new Error('driver error'), driverError),
      ) as UniqueConstraintError;
    }

    it('uses the names of the attributes in the items', () => {
      const items = formatError().errors;

      expect(items.map(item => item.path)).to.deep.equal(['givenName', 'familyName']);
      expect(items.map(item => item.message)).to.deep.equal([
        'givenName must be unique',
        'familyName must be unique',
      ]);
    });

    it('has the values of the attributes', () => {
      expect(formatError().errors.map(item => item.value)).to.deep.equal(['John', 'Doe']);
    });

    it('keeps the names of the columns in "fields"', () => {
      const { fields } = formatError();

      expect(Array.isArray(fields) ? fields : Object.keys(fields)).to.deep.equal([
        'firstName',
        'lastName',
      ]);
    });
  });
}
