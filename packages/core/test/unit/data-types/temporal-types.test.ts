import { DataTypes, ValidationErrorItem } from '@sequelize/core';
import { expect } from 'chai';
import type { DialectName } from '../../support.js';
import {
  createSequelizeInstance,
  expectPerDialect,
  expectsql,
  sequelize,
  useProcessTimezone,
} from '../../support.js';
import { testDataTypeSql } from './_utils.js';

const dialect = sequelize.dialect;

const now = new Date();
const nowString = now.toISOString();
const nowDateOnly = nowString.slice(0, 10);

describe('DataTypes.DATE', () => {
  describe('toSql', () => {
    testDataTypeSql('DATE', DataTypes.DATE, {
      'db2 ibmi snowflake': 'TIMESTAMP',
      postgres: 'TIMESTAMP WITH TIME ZONE',
      mssql: 'DATETIMEOFFSET',
      'mariadb mysql': 'DATETIME',
      sqlite3: 'TEXT',
      oracle: 'TIMESTAMP WITH LOCAL TIME ZONE',
    });

    testDataTypeSql('DATE(0)', DataTypes.DATE(0), {
      postgres: 'TIMESTAMP(0) WITH TIME ZONE',
      mssql: 'DATETIMEOFFSET(0)',
      'mariadb mysql': 'DATETIME(0)',
      'db2 ibmi snowflake': 'TIMESTAMP(0)',
      sqlite3: 'TEXT',
      oracle: 'TIMESTAMP WITH LOCAL TIME ZONE',
    });

    testDataTypeSql('DATE(6)', DataTypes.DATE(6), {
      'db2 ibmi snowflake': 'TIMESTAMP(6)',
      postgres: 'TIMESTAMP(6) WITH TIME ZONE',
      mssql: 'DATETIMEOFFSET(6)',
      mariadb: 'DATETIME(6)',
      mysql: 'DATETIME(6)',
      sqlite3: 'TEXT',
      oracle: 'TIMESTAMP WITH LOCAL TIME ZONE',
    });
  });

  const type = DataTypes.DATE().toDialectDataType(dialect);

  // `escape` is the "inline value" code path, used whenever a value is embedded directly in the
  // SQL string instead of being sent as a bind parameter (e.g. `where` clauses in `findAll`).
  // It is a completely different code path from `getBindParamSql` / `toBindableValue`.
  describe('escape (inline value)', () => {
    it('escapes a Date object', () => {
      expectsql(type.escape(new Date('2022-01-01T12:13:14.123Z')), {
        default: `'2022-01-01 12:13:14.123 +00:00'`,
        'mariadb mysql': `'2022-01-01 12:13:14'`,
        'db2 ibmi snowflake': `'2022-01-01 12:13:14.123'`,
        mssql: `N'2022-01-01 12:13:14.123 +00:00'`,
        oracle: `TO_TIMESTAMP_TZ('2022-01-01 12:13:14.123 +00:00', 'YYYY-MM-DD HH24:MI:SS.FFTZH:TZM')`,
      });
    });

    it('escapes a date string', () => {
      expectsql(type.escape('2022-01-01T12:13:14.123Z'), {
        default: `'2022-01-01 12:13:14.123 +00:00'`,
        'mariadb mysql': `'2022-01-01 12:13:14'`,
        'db2 ibmi snowflake': `'2022-01-01 12:13:14.123'`,
        mssql: `N'2022-01-01 12:13:14.123 +00:00'`,
        oracle: `TO_TIMESTAMP_TZ('2022-01-01 12:13:14.123 +00:00', 'YYYY-MM-DD HH24:MI:SS.FFTZH:TZM')`,
      });
    });

    it('escapes the unix epoch', () => {
      expectsql(type.escape(0), {
        default: `'1970-01-01 00:00:00.000 +00:00'`,
        'mariadb mysql': `'1970-01-01 00:00:00'`,
        'db2 ibmi snowflake': `'1970-01-01 00:00:00.000'`,
        mssql: `N'1970-01-01 00:00:00.000 +00:00'`,
        oracle: `TO_TIMESTAMP_TZ('1970-01-01 00:00:00.000 +00:00', 'YYYY-MM-DD HH24:MI:SS.FFTZH:TZM')`,
      });
    });
  });

  describe('validate', () => {
    it('should throw an error if `value` is invalid', () => {
      expect(() => {
        type.validate('foobar');
      }).to.throw(ValidationErrorItem, `'foobar' is not a valid date`);
    });

    it('does not throw if the value is a date string or Date object', () => {
      expect(() => type.validate(now)).not.to.throw();
      expect(() => type.validate(nowString)).not.to.throw();
    });

    if (dialect.supports.dataTypes.DATETIME.infinity) {
      it('accepts Infinity/-Infinity', () => {
        expect(() => type.validate(Number.POSITIVE_INFINITY)).not.to.throw();
        expect(() => type.validate(Number.NEGATIVE_INFINITY)).not.to.throw();
      });
    }
  });

  describe('sanitize', () => {
    it('sanitizes a Date object or string to a Date object', () => {
      expect(type.sanitize(now)).to.equalTime(now);
      expect(type.sanitize(nowString)).to.equalTime(now);
    });

    if (dialect.supports.dataTypes.DATETIME.infinity) {
      it('does not modify numeric Infinity/-Infinity', () => {
        expect(type.sanitize(Number.POSITIVE_INFINITY)).to.equal(Number.POSITIVE_INFINITY);
        expect(type.sanitize(Number.NEGATIVE_INFINITY)).to.equal(Number.NEGATIVE_INFINITY);
      });

      it('sanitizes string "Infinity"/"-Infinity" to numeric Infinity/-Infinity', () => {
        expect(type.sanitize('Infinity')).to.equal(Number.POSITIVE_INFINITY);
        expect(type.sanitize('-Infinity')).to.equal(Number.NEGATIVE_INFINITY);
      });
    }
  });

  describe('parseDatabaseValue', () => {
    useProcessTimezone('Europe/Amsterdam');

    interface DriverTimestampCase {
      driverValue: unknown;
      expected: string;
      timezone?: string;
    }

    const driverTimestamps: Partial<
      Record<DialectName, { databaseDataType: unknown; cases: DriverTimestampCase[] }>
    > = {
      db2: {
        databaseDataType: 'TIMESTAMP',
        cases: [
          { driverValue: '2022-01-15 10:20:30.123456', expected: '2022-01-15T10:20:30.123Z' },
          { driverValue: '2022-07-15 10:20:30.123456', expected: '2022-07-15T10:20:30.123Z' },
        ],
      },
      ibmi: {
        databaseDataType: 93,
        cases: [
          { driverValue: '2022-01-15 10:20:30.123456', expected: '2022-01-15T10:20:30.123Z' },
          { driverValue: '2022-07-15 10:20:30.123456', expected: '2022-07-15T10:20:30.123Z' },
          { driverValue: '2022-01-15 10:20:30', expected: '2022-01-15T10:20:30.000Z' },
          { driverValue: '2022-01-15-10.20.30.123456', expected: '2022-01-15T10:20:30.123Z' },
          { driverValue: '2022-07-15-10.20.30.123456', expected: '2022-07-15T10:20:30.123Z' },
        ],
      },
      snowflake: {
        databaseDataType: 'timestamp_ntz',
        cases: [
          {
            driverValue: new Date('2022-01-15T10:20:30.123Z'),
            expected: '2022-01-15T10:20:30.123Z',
          },
          {
            driverValue: new Date('2022-07-15T10:20:30.123Z'),
            expected: '2022-07-15T10:20:30.123Z',
          },
          {
            timezone: 'Asia/Tokyo',
            driverValue: new Date('2022-01-15T10:20:30.123Z'),
            expected: '2022-01-15T01:20:30.123Z',
          },
          {
            timezone: 'America/New_York',
            driverValue: new Date('2022-01-15T10:20:30.123Z'),
            expected: '2022-01-15T15:20:30.123Z',
          },
          {
            timezone: 'America/New_York',
            driverValue: new Date('2022-07-15T10:20:30.123Z'),
            expected: '2022-07-15T14:20:30.123Z',
          },
          {
            timezone: 'Etc/UTC',
            driverValue: new Date('0099-01-15T10:20:30.123Z'),
            expected: '0099-01-15T10:20:30.123Z',
          },
          {
            timezone: '-05:00',
            driverValue: new Date('2022-07-15T10:20:30.123Z'),
            expected: '2022-07-15T15:20:30.123Z',
          },
          {
            timezone: '+00:15',
            driverValue: new Date('2022-07-15T10:20:30.123Z'),
            expected: '2022-07-15T10:05:30.123Z',
          },
        ],
      },
    };

    const driverTimestamp = driverTimestamps[dialect.name as DialectName];

    for (const { driverValue, expected, timezone } of driverTimestamp?.cases ?? []) {
      const driverValueString =
        driverValue instanceof Date ? driverValue.toISOString() : String(driverValue);

      it(`parses the TIMESTAMP driver value ${driverValueString} with timezone option ${timezone ?? 'default'} independently of the process time zone`, () => {
        const localDialect = timezone ? createSequelizeInstance({ timezone }).dialect : dialect;
        const localType = DataTypes.DATE().toDialectDataType(localDialect);
        const parse = localDialect.getParserForDatabaseDataType(driverTimestamp!.databaseDataType);
        const value = localType.parseDatabaseValue(parse ? parse(driverValue) : driverValue);

        expect(value).to.be.instanceOf(Date);
        expect((value as Date).toISOString()).to.equal(expected);
      });
    }
  });

  describe('toBindableValue', () => {
    if (dialect.supports.dataTypes.DATETIME.infinity) {
      it('stringifies numeric Infinity/-Infinity', () => {
        expect(type.toBindableValue(Number.POSITIVE_INFINITY)).to.equal('infinity');
        expect(type.toBindableValue(Number.NEGATIVE_INFINITY)).to.equal('-infinity');
      });
    }

    it('formats a date that precedes the unix epoch', () => {
      expectPerDialect(() => type.toBindableValue(new Date('1969-07-20T20:17:40.123Z')), {
        default: '1969-07-20 20:17:40.123 +00:00',
        'mariadb mysql': '1969-07-20 20:17:40',
        'db2 ibmi snowflake': '1969-07-20 20:17:40.123',
      });
    });

    if (dialect.supports.globalTimeZoneConfig) {
      it('uses the offset of the "timezone" option', () => {
        const offsetType = DataTypes.DATE().toDialectDataType(
          createSequelizeInstance({ timezone: '+05:30' }).dialect,
        );

        expectPerDialect(() => offsetType.toBindableValue(new Date('2022-01-01T12:13:14.123Z')), {
          default: '2022-01-01 17:43:14.123 +05:30',
          'mariadb mysql': '2022-01-01 17:43:14',
          snowflake: '2022-01-01 17:43:14.123',
        });

        expectPerDialect(() => offsetType.toBindableValue(new Date('1969-07-20T20:17:40.123Z')), {
          default: '1969-07-21 01:47:40.123 +05:30',
          'mariadb mysql': '1969-07-21 01:47:40',
          snowflake: '1969-07-21 01:47:40.123',
        });
      });

      for (const timezone of ['+05', '+0500']) {
        it(`accepts ${timezone} as the "timezone" option`, () => {
          const offsetType = DataTypes.DATE().toDialectDataType(
            createSequelizeInstance({ timezone }).dialect,
          );

          expectPerDialect(() => offsetType.toBindableValue(new Date('2022-01-01T12:13:14.123Z')), {
            default: '2022-01-01 17:13:14.123 +05:00',
            'mariadb mysql': '2022-01-01 17:13:14',
            snowflake: '2022-01-01 17:13:14.123',
          });
        });
      }

      it('reads small "timezone" offsets as minutes', () => {
        const positiveType = DataTypes.DATE().toDialectDataType(
          createSequelizeInstance({ timezone: '+00:15' }).dialect,
        );

        expectPerDialect(() => positiveType.toBindableValue(new Date('2022-01-01T12:13:14.123Z')), {
          default: '2022-01-01 12:28:14.123 +00:15',
          'mariadb mysql': '2022-01-01 12:28:14',
          snowflake: '2022-01-01 12:28:14.123',
        });

        const negativeType = DataTypes.DATE().toDialectDataType(
          createSequelizeInstance({ timezone: '-00:15' }).dialect,
        );

        expectPerDialect(() => negativeType.toBindableValue(new Date('2022-01-01T12:13:14.123Z')), {
          default: '2022-01-01 11:58:14.123 -00:15',
          'mariadb mysql': '2022-01-01 11:58:14',
          snowflake: '2022-01-01 11:58:14.123',
        });
      });

      it('uses the offset of the "timezone" option whatever the time zone of the process is', () => {
        const offsetType = DataTypes.DATE().toDialectDataType(
          createSequelizeInstance({ timezone: '+05:30' }).dialect,
        );

        // restored by assignment: on Windows, deleting TZ does not reset the time zone of the process
        const processTimeZone =
          process.env.TZ ?? new Intl.DateTimeFormat().resolvedOptions().timeZone;
        // daylight saving time starts in this time zone half an hour after the date below
        process.env.TZ = 'America/New_York';

        try {
          expectPerDialect(() => offsetType.toBindableValue(new Date('2022-03-13T06:30:00.000Z')), {
            default: '2022-03-13 12:00:00.000 +05:30',
            'mariadb mysql': '2022-03-13 12:00:00',
            snowflake: '2022-03-13 12:00:00.000',
          });
        } finally {
          process.env.TZ = processTimeZone;
        }
      });

      it('uses the offset that the time zone of the "timezone" option has on that date', () => {
        const namedType = DataTypes.DATE().toDialectDataType(
          createSequelizeInstance({ timezone: 'America/New_York' }).dialect,
        );

        expectPerDialect(() => namedType.toBindableValue(new Date('2022-01-01T12:13:14.123Z')), {
          default: '2022-01-01 07:13:14.123 -05:00',
          'mariadb mysql': '2022-01-01 07:13:14',
          snowflake: '2022-01-01 07:13:14.123',
        });

        expectPerDialect(() => namedType.toBindableValue(new Date('2022-07-01T12:13:14.123Z')), {
          default: '2022-07-01 08:13:14.123 -04:00',
          'mariadb mysql': '2022-07-01 08:13:14',
          snowflake: '2022-07-01 08:13:14.123',
        });
      });

      describe('dates before 1970 in a named time zone', () => {
        const toBindableValue = (timezone: string, date: string) =>
          DataTypes.DATE(3)
            .toDialectDataType(createSequelizeInstance({ timezone }).dialect)
            .toBindableValue(new Date(date));

        const writesOffset = String(toBindableValue('Etc/UTC', '2022-01-01T00:00:00Z')).endsWith(
          ' +00:00',
        );

        it('uses the offset of the time zone', () => {
          expect(toBindableValue('America/New_York', '1950-07-01T12:00:00.123Z')).to.equal(
            `1950-07-01 08:00:00.123${writesOffset ? ' -04:00' : ''}`,
          );
          expect(toBindableValue('Etc/UTC', '1950-07-01T12:00:00.123Z')).to.equal(
            `1950-07-01 12:00:00.123${writesOffset ? ' +00:00' : ''}`,
          );
        });

        it('rounds offsets with seconds to whole minutes, for the same moment', () => {
          expect(toBindableValue('Africa/Monrovia', '1960-07-01T12:00:00.123Z')).to.equal(
            writesOffset ? '1960-07-01 11:16:00.123 -00:44' : '1960-07-01 11:15:30.123',
          );

          for (const milliseconds of ['000', '123']) {
            expect(
              toBindableValue('Europe/Paris', `1900-03-04T05:06:07.${milliseconds}Z`),
            ).to.equal(
              writesOffset
                ? `1900-03-04 05:15:07.${milliseconds} +00:09`
                : `1900-03-04 05:15:28.${milliseconds}`,
            );
          }
        });
      });
    }
  });
});

describe('DataTypes.DATEONLY', () => {
  describe('toSql', () => {
    testDataTypeSql('DATEONLY', DataTypes.DATEONLY, {
      default: 'DATE',
      sqlite3: 'TEXT',
    });
  });

  const type = DataTypes.DATEONLY().toDialectDataType(dialect);

  // See the comment on DataTypes.DATE#escape above: this is the inline (non-bind) code path,
  // which had no test coverage on any dialect prior to this suite.
  describe('escape (inline value)', () => {
    it('escapes a date-only string', () => {
      expectsql(type.escape('2022-01-01'), {
        default: `'2022-01-01'`,
        mssql: `N'2022-01-01'`,
        oracle: `TO_DATE('2022/01/01', 'YYYY/MM/DD')`,
      });
    });

    it('escapes a Date object', () => {
      expectsql(type.escape(new Date('2022-01-01T12:13:14.123Z')), {
        default: `'2022-01-01'`,
        mssql: `N'2022-01-01'`,
        oracle: `TO_DATE('2022/01/01', 'YYYY/MM/DD')`,
      });
    });

    it('escapes the unix epoch', () => {
      expectsql(type.escape(0), {
        default: `'1970-01-01'`,
        mssql: `N'1970-01-01'`,
        oracle: `TO_DATE('1970/01/01', 'YYYY/MM/DD')`,
      });
    });

    it('preserves years below 100', () => {
      expectsql(type.escape('0000-02-29'), {
        default: `'0000-02-29'`,
        mssql: `N'0000-02-29'`,
        oracle: `TO_DATE('0000/02/29', 'YYYY/MM/DD')`,
      });
      expectsql(type.escape('0001-01-01'), {
        default: `'0001-01-01'`,
        mssql: `N'0001-01-01'`,
        oracle: `TO_DATE('0001/01/01', 'YYYY/MM/DD')`,
      });
      expectsql(type.escape('0099-12-31'), {
        default: `'0099-12-31'`,
        mssql: `N'0099-12-31'`,
        oracle: `TO_DATE('0099/12/31', 'YYYY/MM/DD')`,
      });
    });
  });

  describe('validate', () => {
    if (dialect.supports.dataTypes.DATEONLY.infinity) {
      it('DATEONLY should stringify Infinity/-Infinity to infinity/-infinity', () => {
        expect(type.toBindableValue(Number.POSITIVE_INFINITY)).to.equal('infinity');
        expect(type.toBindableValue(Number.NEGATIVE_INFINITY)).to.equal('-infinity');
      });
    }
  });

  describe('sanitize', () => {
    it('sanitizes a Date object or string to a string', () => {
      expect(type.sanitize(now)).to.equal(nowDateOnly);
      expect(type.sanitize(nowString)).to.equal(nowDateOnly);
    });

    it('preserves years below 100', () => {
      expect(type.sanitize('0000-02-29')).to.equal('0000-02-29');
      expect(type.sanitize('0001-01-01')).to.equal('0001-01-01');
      expect(type.sanitize('0099-12-31')).to.equal('0099-12-31');
      expect(type.sanitize('0100-01-01')).to.equal('0100-01-01');
      expect(type.sanitize('0001-02-29')).to.equal('0001-03-01');
      expect(type.sanitize('0001-01-01T00:30:00+01:00')).to.equal('0000-12-31');

      const date = new Date(0);
      date.setUTCFullYear(1, 0, 1);
      expect(type.sanitize(date)).to.equal('0001-01-01');
      expect(type.sanitize(date.valueOf())).to.equal('0001-01-01');
    });

    if (dialect.supports.dataTypes.DATEONLY.infinity) {
      it('does not modify numeric infinity', () => {
        expect(type.sanitize(Number.POSITIVE_INFINITY)).to.equal(Number.POSITIVE_INFINITY);
        expect(type.sanitize(Number.NEGATIVE_INFINITY)).to.equal(Number.NEGATIVE_INFINITY);
      });

      it('sanitizes string Infinity/-Infinity to their numeric counterpart', () => {
        expect(type.sanitize('Infinity')).to.equal(Number.POSITIVE_INFINITY);
        expect(type.sanitize('-Infinity')).to.equal(Number.NEGATIVE_INFINITY);
      });
    }
  });
});

describe('DataTypes.TIME', () => {
  describe('toSql', () => {
    testDataTypeSql('TIME', DataTypes.TIME, {
      default: 'TIME',
      sqlite3: 'TEXT',
    });

    testDataTypeSql('TIME(6)', DataTypes.TIME(6), {
      default: 'TIME(6)',
      db2: new Error(`db2 does not support the TIME(precision) data type.
See https://sequelize.org/docs/v7/models/data-types/ for a list of supported data types.`),
      sqlite3: 'TEXT',
      oracle: new Error(`oracle does not support the TIME(precision) data type.
See https://sequelize.org/docs/v7/models/data-types/ for a list of supported data types.`),
    });
  });
});

describe('DataTypes.NOW', () => {
  describe('toSql', () => {
    testDataTypeSql('NOW', DataTypes.NOW, {
      default: 'NOW',
      db2: 'CURRENT TIME',
      mssql: 'GETDATE()',
      oracle: 'SYSDATE',
    });
  });
});
