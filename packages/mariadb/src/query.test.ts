import { DataTypes, Sequelize } from '@sequelize/core';
import { MariaDbDialect, MariaDbQuery } from '@sequelize/mariadb';
import { expect } from 'chai';

// The driver only exposes these as methods, hence the shape.
function metaColumn(options: {
  name: string;
  orgName?: string;
  orgTable?: string;
  json?: boolean;
}) {
  return {
    name: () => options.name,
    orgName: () => options.orgName ?? options.name,
    orgTable: () => options.orgTable ?? 'Users',
    isDataTypeFormatJson: () => options.json ?? false,
  };
}

describe('MariaDbQuery#handleJsonSelectQuery', () => {
  const sequelize = new Sequelize({ dialect: MariaDbDialect });

  const User = sequelize.define('User', {
    data: DataTypes.JSON,
    payload: { type: DataTypes.JSON, columnName: 'payload_json' },
    name: DataTypes.STRING,
  });

  function handle(
    rows: Array<Record<string, unknown>>,
    meta?: Array<ReturnType<typeof metaColumn>>,
  ) {
    const rowsWithMeta = Object.assign(rows, { meta });
    const query = new MariaDbQuery({}, sequelize, { model: User, plain: false, raw: false });

    query.handleJsonSelectQuery(rowsWithMeta);

    return rows;
  }

  it('parses JSON columns that the server returned as a string', () => {
    const rows = handle(
      [{ id: 1, data: '{"a":1}', name: 'Zoe' }],
      [metaColumn({ name: 'id' }), metaColumn({ name: 'data' }), metaColumn({ name: 'name' })],
    );

    expect(rows[0].data).to.deep.equal({ a: 1 });
  });

  it('leaves values the driver already parsed alone', () => {
    const rows = handle(
      [{ id: 1, data: { a: 1 } }],
      [metaColumn({ name: 'id' }), metaColumn({ name: 'data', json: true })],
    );

    expect(rows[0].data).to.deep.equal({ a: 1 });
  });

  it('does not parse a column the server reported as being in the json format', () => {
    const rows = handle(
      [{ id: 1, data: '"a string that is itself valid json"' }],
      [metaColumn({ name: 'id' }), metaColumn({ name: 'data', json: true })],
    );

    expect(rows[0].data).to.equal('"a string that is itself valid json"');
  });

  it('matches metadata by column, not by the position of the attribute in the model', () => {
    const rows = handle(
      [{ id: 1, data: '{"a":1}', payload: { b: 2 }, name: 'Zoe' }],
      [
        metaColumn({ name: 'name' }),
        metaColumn({ name: 'payload_json', json: true }),
        metaColumn({ name: 'data' }),
        metaColumn({ name: 'id' }),
      ],
    );

    expect(rows[0].data).to.deep.equal({ a: 1 });
    expect(rows[0].payload).to.deep.equal({ b: 2 });
  });

  it('matches metadata by the attribute name as well as by the column name', () => {
    const rows = handle(
      [{ id: 1, payload: '{"b":2}' }],
      [metaColumn({ name: 'id' }), metaColumn({ name: 'payload' })],
    );

    expect(rows[0].payload).to.deep.equal({ b: 2 });
  });

  it('falls back to the original column name when the column was aliased', () => {
    const rows = handle(
      [{ id: 1, data: '{"a":1}' }],
      [metaColumn({ name: 'id' }), metaColumn({ name: 'user_data', orgName: 'data' })],
    );

    expect(rows[0].data).to.deep.equal({ a: 1 });
  });

  it('does not match the original column name of a column from another table', () => {
    const rows = handle(
      [{ id: 1, data: '{"a":1}' }],
      [
        metaColumn({ name: 'id' }),
        metaColumn({ name: 'Profile.data', orgName: 'data', orgTable: 'Profiles', json: true }),
        metaColumn({ name: 'data' }),
      ],
    );

    expect(rows[0].data).to.deep.equal({ a: 1 });
  });

  it('parses the value when no metadata describes the column', () => {
    expect(handle([{ id: 1, data: '{"a":1}' }])[0].data).to.deep.equal({ a: 1 });
    expect(handle([{ id: 1, data: '{"a":1}' }], [])[0].data).to.deep.equal({ a: 1 });
  });

  it('finds columns by their minified alias', () => {
    const rows = [{ _0: '{"a":1}', _1: '"a string that is itself valid json"' }];
    const query = new MariaDbQuery({}, sequelize, {
      model: User,
      plain: false,
      raw: false,
      aliasesMapping: new Map([
        ['_0', 'data'],
        ['_1', 'payload'],
      ]),
    });

    query.handleJsonSelectQuery(
      Object.assign(rows, {
        meta: [metaColumn({ name: '_0' }), metaColumn({ name: '_1', json: true })],
      }),
    );

    expect(rows[0]).to.deep.equal({ _0: { a: 1 }, _1: '"a string that is itself valid json"' });
  });

  describe('with includes', () => {
    const Profile = sequelize.define('Profile', {
      data: DataTypes.JSON,
      settings: { type: DataTypes.JSON, columnName: 'settings_json' },
    });

    function handleIncludes(
      row: Record<string, unknown>,
      meta: Array<ReturnType<typeof metaColumn>>,
      aliasesMapping?: Map<string, string>,
    ) {
      const query = new MariaDbQuery({}, sequelize, {
        model: User,
        plain: false,
        raw: false,
        includeMap: {
          profile: { model: Profile, includeMap: { owner: { model: User } } },
        },
        aliasesMapping,
      } as any);

      query.handleJsonSelectQuery(Object.assign([row], { meta }));

      return row;
    }

    it('parses the JSON columns of included models', () => {
      const row = handleIncludes(
        {
          id: 1,
          data: '{"a":1}',
          'profile.data': '{"b":2}',
          'profile.settings': '[3]',
          'profile.owner.data': '{"c":4}',
        },
        [
          metaColumn({ name: 'id' }),
          metaColumn({ name: 'data' }),
          metaColumn({ name: 'profile.data', orgName: 'data', orgTable: 'Profiles' }),
          metaColumn({ name: 'profile.settings', orgName: 'settings_json', orgTable: 'Profiles' }),
          metaColumn({ name: 'profile.owner.data', orgName: 'data' }),
        ],
      );

      expect(row).to.deep.equal({
        id: 1,
        data: { a: 1 },
        'profile.data': { b: 2 },
        'profile.settings': [3],
        'profile.owner.data': { c: 4 },
      });
    });

    it('does not parse included columns that the driver already parsed', () => {
      const text = '"a string that is itself valid json"';
      const row = handleIncludes({ id: 1, 'profile.data': text }, [
        metaColumn({ name: 'id' }),
        metaColumn({ name: 'profile.data', orgName: 'data', orgTable: 'Profiles', json: true }),
      ]);

      expect(row['profile.data']).to.equal(text);
    });

    it('finds included columns by their minified alias', () => {
      const row = handleIncludes(
        { id: 1, _1: '{"b":2}' },
        [metaColumn({ name: 'id' }), metaColumn({ name: '_1' })],
        new Map([['_1', 'profile.data']]),
      );

      expect(row._1).to.deep.equal({ b: 2 });
    });
  });

  it('ignores queries that are not tied to a model', () => {
    const rows = [{ data: '{"a":1}' }];
    const query = new MariaDbQuery({}, sequelize, { plain: false, raw: false });

    query.handleJsonSelectQuery(Object.assign(rows, { meta: [] }));

    expect(rows[0].data).to.equal('{"a":1}');
  });
});
