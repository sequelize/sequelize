'use strict';

const chai = require('chai'),
  expect = chai.expect,
  QueryTypes = require('sequelize/lib/query-types'),
  Query = require('sequelize/lib/dialects/postgres/query');

describe('[POSTGRES Specific] Query', () => {
  describe('run with SHOW INDEXES', () => {
    const createQuery = rows => {
      const query = Object.create(Query.prototype);
      query.options = { type: QueryTypes.SHOWINDEXES };
      query.sequelize = {
        options: {},
        log() {},
        getQueryInterface: () => ({
          queryGenerator: {
            fromArray: text => text.replace(/^{/, '').replace(/}$/, '').split(',')
          }
        })
      };
      query.connection = {
        query(sql, callback) {
          callback(null, { rows, rowCount: rows.length });
        }
      };
      return query;
    };

    it('does not treat INCLUDE columns as key attributes', async () => {
      const rows = await createQuery([{
        definition: 'CREATE INDEX users_created_at_key ON public.users USING btree (users_created_at_key) INCLUDE (id)',
        indkey: '1 2',
        column_indexes: [1, 2],
        column_names: '{users_created_at_key,id}'
      }]).run('SHOW INDEXES FROM "users"');

      expect(rows[0].fields).to.have.lengthOf(1);
      expect(rows[0].fields[0].attribute).to.equal('users_created_at_key');
    });

    it('keeps parsing collation and order of the key attributes', async () => {
      const rows = await createQuery([{
        definition: 'CREATE INDEX users_name_key ON public.users USING btree (name COLLATE "en_US" DESC, email) INCLUDE (id)',
        indkey: '2 3 1',
        column_indexes: [1, 2, 3],
        column_names: '{id,name,email}'
      }]).run('SHOW INDEXES FROM "users"');

      expect(rows[0].fields).to.deep.equal([
        { attribute: 'name', collate: 'en_US', order: 'DESC', length: undefined },
        { attribute: 'email', collate: undefined, order: undefined, length: undefined }
      ]);
    });
  });
});
