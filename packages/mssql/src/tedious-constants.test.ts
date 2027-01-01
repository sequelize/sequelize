import { TDS_VERSION, TEDIOUS_ISOLATION_LEVEL } from '@sequelize/mssql';
import { expect } from 'chai';
import * as Tedious from 'tedious';

describe('tedious constants', () => {
  it('are the same as those of tedious', () => {
    expect(TDS_VERSION).to.deep.equal(Tedious.TDS_VERSION);
    expect(TEDIOUS_ISOLATION_LEVEL).to.deep.equal(Tedious.ISOLATION_LEVEL);
  });
});
