import { expect } from 'chai';
import oracledb from 'oracledb';
import { ORACLEDB_CONSTANTS, toDriverBindDefinition } from './bind-definition.js';

describe('toDriverBindDefinition', () => {
  it('knows the name of every type of the driver', () => {
    const typeNames = Object.entries(oracledb)
      .filter(([, value]) => value instanceof oracledb.DB_TYPE_NUMBER.constructor)
      .map(([name]) => name);

    expect(typeNames).to.include('DB_TYPE_NUMBER');
    expect(ORACLEDB_CONSTANTS).to.include.all.keys(typeNames);
  });

  it('replaces every name with the value of the driver', () => {
    for (const name of Object.values(ORACLEDB_CONSTANTS)) {
      const { type } = toDriverBindDefinition(oracledb, { type: name });

      expect(type, name).to.not.equal(undefined);
      expect(type, name).to.equal(oracledb[name]);
    }
  });

  it('keeps the other options, the values of the driver and the names of object types', () => {
    expect(
      toDriverBindDefinition(oracledb, { dir: 'BIND_OUT', type: 'STRING', maxSize: 40 }),
    ).to.deep.equal({ dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 40 });
    expect(
      toDriverBindDefinition(oracledb, { dir: oracledb.BIND_IN, type: oracledb.NUMBER }),
    ).to.deep.equal({ dir: oracledb.BIND_IN, type: oracledb.NUMBER });
    expect(toDriverBindDefinition(oracledb, { type: 'MDSYS.SDO_GEOMETRY' })).to.deep.equal({
      type: 'MDSYS.SDO_GEOMETRY',
    });
  });
});
