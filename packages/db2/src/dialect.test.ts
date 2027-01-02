import { Sequelize } from '@sequelize/core';
import { Db2Dialect } from '@sequelize/db2';
import { expect } from 'chai';

describe('Db2Dialect#escapeBuffer', () => {
  const { dialect } = new Sequelize({ dialect: Db2Dialect });

  it('writes the bytes in hexadecimal', () => {
    expect(dialect.escapeBuffer(Buffer.from([0x00, 0x27, 0xff]))).to.equal(`BLOB(X'0027ff')`);
    expect(dialect.escapeBuffer(Buffer.alloc(0))).to.equal(`BLOB(X'')`);
  });

  it('splits buffers that are too long for one constant', () => {
    const fullPart = `BLOB(X'${'ab'.repeat(16_336)}')`;

    expect(dialect.escapeBuffer(Buffer.alloc(16_336, 0xab))).to.equal(fullPart);
    expect(dialect.escapeBuffer(Buffer.alloc(32_673, 0xab))).to.equal(
      `${fullPart} || ${fullPart} || BLOB(X'ab')`,
    );
  });
});
