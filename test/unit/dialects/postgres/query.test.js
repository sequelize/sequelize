'use strict';

const chai = require('chai'),
  expect = chai.expect,
  sinon = require('sinon'),
  Support = require('../../support'),
  Query = require('sequelize/lib/dialects/postgres/query'),
  dialect = Support.getTestDialect();

if (dialect.match(/^postgres/)) {
  describe('[POSTGRES Specific] Query', () => {
    describe('run', () => {
      const parameters = [Buffer.from([0x00, 0xff]), new Uint8Array([0x5c]), 'text', null, [Buffer.from([0x00])]];

      function buildQuery(native, error) {
        const connection = { query: sinon.stub().callsArgWith(2, error, { rows: [], rowCount: 0 }) };
        const query = new Query(connection, { config: { native }, options: {}, log() {} }, {});

        return { connection, query };
      }

      it('sends binary parameters to pg-native as hex text', async () => {
        const { connection, query } = buildQuery(true, null);

        await query.run('SELECT 1', parameters);

        expect(connection.query.firstCall.args[1]).to.deep.equal(['\\x00ff', '\\x5c', 'text', null, [Buffer.from([0x00])]]);
      });

      it('sends binary parameters to pg unchanged', async () => {
        const { connection, query } = buildQuery(false, null);

        await query.run('SELECT 1', parameters);

        expect(connection.query.firstCall.args[1]).to.equal(parameters);
      });

      it('reports the original parameters when a pg-native query fails', async () => {
        const { query } = buildQuery(true, new Error('failure'));

        const error = await query.run('SELECT 1', parameters).catch(error_ => error_);

        expect(error.parameters).to.equal(parameters);
      });
    });
  });
}
