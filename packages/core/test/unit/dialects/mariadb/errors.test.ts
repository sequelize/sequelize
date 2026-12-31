import { DataTypes, ForeignKeyConstraintError, UniqueConstraintError } from '@sequelize/core';
import { expect } from 'chai';
import * as Support from '../../../support.js';

const dialect = Support.getTestDialect();
const queryProto = Support.sequelize.dialect.Query.prototype;

if (dialect === 'mariadb') {
  describe('[MARIADB Specific] ForeignKeyConstraintError - error message parsing', () => {
    it('FK Errors with ` quotation char are parsed correctly', () => {
      const fakeErr: any = new Error(
        'Cannot delete or update a parent row: a foreign key constraint fails (`table`.`brothers`, CONSTRAINT `brothers_ibfk_1` FOREIGN KEY (`personId`) REFERENCES `people` (`id`) ON UPDATE CASCADE).',
      );

      fakeErr.errno = 1451;

      const parsedErr: any = queryProto.formatError(fakeErr);

      expect(parsedErr).to.be.instanceOf(ForeignKeyConstraintError);
      expect(parsedErr.cause).to.equal(fakeErr);
      expect(parsedErr.reltype).to.equal('parent');
      expect(parsedErr.table).to.equal('people');
      expect(parsedErr.fields).to.be.an('array').to.deep.equal(['personId']);
      expect(parsedErr.value).to.be.undefined;
      expect(parsedErr.index).to.equal('brothers_ibfk_1');
    });

    it('FK Errors with " quotation char are parsed correctly', () => {
      const fakeErr: any = new Error(
        'Cannot delete or update a parent row: a foreign key constraint fails ("table"."brothers", CONSTRAINT "brothers_ibfk_1" FOREIGN KEY ("personId") REFERENCES "people" ("id") ON UPDATE CASCADE).',
      );

      fakeErr.errno = 1451;

      const parsedErr: any = queryProto.formatError(fakeErr);

      expect(parsedErr).to.be.instanceOf(ForeignKeyConstraintError);
      expect(parsedErr.cause).to.equal(fakeErr);
      expect(parsedErr.reltype).to.equal('parent');
      expect(parsedErr.table).to.equal('people');
      expect(parsedErr.fields).to.be.an('array').to.deep.equal(['personId']);
      expect(parsedErr.value).to.be.undefined;
      expect(parsedErr.index).to.equal('brothers_ibfk_1');
    });

    it('newlines contained in err message are parsed correctly', () => {
      const fakeErr: any = new Error(
        "(conn=43, no: 1062, SQLState: 23000) Duplicate entry 'unique name one\r' for key 'models_uniqueName2_unique'\nsql: INSERT INTO `models` (`id`,`uniqueName1`,`uniqueName2`,`createdAt`,`updatedAt`) VALUES (DEFAULT,?,?,?,?); - parameters:['this is ok','unique name one','2019-01-18 09:05:28.496','2019-01-18 09:05:28.496']",
      );

      fakeErr.errno = 1062;

      const parsedErr: any = queryProto.formatError(fakeErr);

      expect(parsedErr).to.be.instanceOf(UniqueConstraintError);
      expect(parsedErr.cause).to.equal(fakeErr);
      expect(parsedErr.fields.models_uniqueName2_unique).to.equal('unique name one\r');
    });
  });

  describe('[MARIADB Specific] UniqueConstraintError - error message parsing', () => {
    function parseDuplicateEntryError(value: any, indexName: string) {
      const User = Support.sequelize.define('User', {
        email: { type: DataTypes.STRING, unique: true },
        linkId: { type: DataTypes.INTEGER, unique: 'link' },
        country: { type: DataTypes.STRING, unique: 'link' },
        url: { type: DataTypes.STRING, unique: 'link' },
      });

      const fakeErr: any = new Error(
        `(conn=43, no: 1062, SQLState: 23000) Duplicate entry '${value}' for key '${indexName}'\nsql: INSERT INTO users - parameters:[]`,
      );

      fakeErr.errno = 1062;

      const query = new Support.sequelize.dialect.Query({}, Support.sequelize, {
        model: User,
        plain: false,
        raw: false,
      });

      return query.formatError(fakeErr);
    }

    it('keeps hyphens in the value of a single-column unique index', () => {
      const parsedErr = parseDuplicateEntryError('jean-luc@example.com', 'users_email_unique');

      expect(parsedErr).to.be.instanceOf(UniqueConstraintError);
      expect(parsedErr.fields).to.deep.equal({ email: 'jean-luc@example.com' });
      expect(parsedErr.errors[0].value).to.equal('jean-luc@example.com');
    });

    it('keeps hyphens in the last value of a composite unique index', () => {
      const parsedErr = parseDuplicateEntryError('1-ua-http://my-site.com/a-b', 'link');

      expect(parsedErr).to.be.instanceOf(UniqueConstraintError);
      expect(parsedErr.fields).to.deep.equal({
        linkId: '1',
        country: 'ua',
        url: 'http://my-site.com/a-b',
      });
    });
  });
}
