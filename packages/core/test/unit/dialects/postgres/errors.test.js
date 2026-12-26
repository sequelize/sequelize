'use strict';

const chai = require('chai');

const expect = chai.expect;
const Support = require('../../../support');

const { Sequelize } = require('@sequelize/core');

const dialect = Support.getTestDialect();
const queryProto = Support.sequelize.dialect.Query.prototype;

function parseError(code, detail) {
  const error = Object.assign(new Error('test error'), { code, detail });

  return queryProto.formatError(error);
}

if (dialect === 'postgres') {
  describe('[POSTGRES Specific] UniqueConstraintError - error detail parsing', () => {
    for (const value of [
      'plain',
      '',
      'hello, world',
      'f(x) = 1',
      '(a) (b)',
      'x) already exists. (y',
      'say "hi"',
      'first line\nsecond line',
    ]) {
      it(`keeps the value ${JSON.stringify(value)} as it is`, () => {
        const parsedErr = parseError('23505', `Key (name)=(${value}) already exists.`);

        expect(parsedErr).to.be.instanceOf(Sequelize.UniqueConstraintError);
        expect(parsedErr.fields).to.deep.equal({ name: value });
        expect(parsedErr.errors[0].path).to.equal('name');
        expect(parsedErr.errors[0].value).to.equal(value);
      });
    }

    it('reads the values of several columns', () => {
      const parsedErr = parseError('23505', 'Key ("userId", label)=(1, a, (b)) already exists.');

      expect(parsedErr.fields).to.deep.equal({ userId: '1', label: 'a, (b)' });
    });

    it('reads the error of a unique index that cannot be created', () => {
      const parsedErr = parseError('23505', 'Key (lower(name))=(a (b)) is duplicated.');

      expect(parsedErr.fields).to.deep.equal({ 'lower(name)': 'a (b)' });
    });
  });

  describe('[POSTGRES Specific] ExclusionConstraintError - error detail parsing', () => {
    it('reads the values of the new row', () => {
      const parsedErr = parseError(
        '23P01',
        'Key ("roomNo", period)=(1, [2,5)) conflicts with existing key ("roomNo", period)=(1, [1,3)).',
      );

      expect(parsedErr).to.be.instanceOf(Sequelize.ExclusionConstraintError);
      expect(parsedErr.fields).to.deep.equal({ roomNo: '1', period: '[2,5)' });
    });
  });
}
