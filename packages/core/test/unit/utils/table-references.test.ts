import { DataTypes, Op, sql } from '@sequelize/core';
import {
  renameIncludeTableReferences,
  renameTableReferences,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/table-references.js';
import { expect } from 'chai';

// renames "posts" to "Post" and "posts->venue" to "venue"
function rename(path: string[]): string[] | undefined {
  if (path[0] !== 'posts') {
    return undefined;
  }

  return path.length > 1 ? path.slice(1) : ['Post'];
}

describe('renameTableReferences', () => {
  const cases: Array<[name: string, build: (post: string, venue: string) => unknown]> = [
    ['col', (post, venue) => [sql.col(`${post}.city`), sql.col(`${venue}.city`)]],
    ['Op.col', post => ({ city: { [Op.col]: `${post}.city` } })],
    ['an association path', post => sql.attribute(`$${post}.city$`)],
    ['a cast association path', post => sql.attribute(`$${post}.city$::text`)],
    ['a JSON association path', post => sql.attribute(`$${post}.data$.key:unquote`)],
    ['fn', post => sql.fn('lower', sql.col(`${post}.city`))],
    ['cast', post => sql.cast(sql.col(`${post}.city`), DataTypes.STRING)],
    ['jsonPath', post => sql.jsonPath(sql.col(`${post}.data`), ['key'])],
    ['unquote', post => sql.unquote(sql.col(`${post}.data`))],
    ['list', post => sql.list([sql.col(`${post}.city`), 'Utrecht'])],
    ['a sql template', post => sql`lower(${sql.col(`${post}.city`)}) = ${'utrecht'}`],
    ['where', post => sql.where(sql.col(`${post}.city`), Op.eq, sql.col(`${post}.name`))],
    ['where with attributes', post => sql.where({ [`$${post}.city$`]: 'Utrecht' })],
    [
      'where keys',
      (post, venue) => ({
        [Op.or]: [{ [`$${post}.city$`]: 'Utrecht' }, { [`$${venue}.city$::text`]: 'Gouda' }],
      }),
    ],
  ];

  for (const [name, build] of cases) {
    it(`renames the tables referenced by ${name}`, () => {
      const value = build('posts', 'posts->venue');

      expect(renameTableReferences(value, rename)).to.deep.equal(build('Post', 'venue'));
      // the value itself is left as is
      expect(value).to.deep.equal(build('posts', 'posts->venue'));
    });
  }

  it('accepts "." between the aliases of nested includes', () => {
    expect(renameTableReferences(sql.col('posts.venue.city'), rename)).to.deep.equal(
      sql.col('venue.city'),
    );
  });

  it('returns the same value if there is nothing to rename', () => {
    const value = {
      city: sql.fn('lower', sql.col('venue.city')),
      name: [sql.attribute('name'), sql.col('name'), 'posts.name', sql.literal('posts.name')],
    };

    expect(renameTableReferences(value, rename)).to.equal(value);
  });

  it('does not rename the keys of values', () => {
    const data = { '$posts.city$': 'Utrecht' };
    const value = {
      data: { [Op.eq]: data, [Op.or]: [data] },
      [Op.and]: [{ meta: data }, sql.where(sql.col('data'), Op.contains, data)],
    };

    expect(renameTableReferences(value, rename)).to.equal(value);
  });

  it('does not rename tables in a literal that contains a subquery', () => {
    const value = sql`${sql.col('posts.city')} = (${sql`SELECT 'Utrecht'`})`;

    expect(renameTableReferences(value, rename)).to.equal(value);
  });

  it('renames the tables referenced by include options, without mutating them', () => {
    const through = { where: { '$posts->venue.id$': 1 } };
    const separate = { separate: true, on: sql.col('posts.city') };
    const includes = [
      {
        on: { city: sql.col('posts.city') },
        attributes: [[sql.col('posts.city'), 'city']],
        include: [through, separate],
        through,
      },
    ];

    const [copy] = renameIncludeTableReferences(includes, rename);

    expect(copy.on).to.deep.equal({ city: sql.col('Post.city') });
    expect(copy.attributes).to.deep.equal([[sql.col('Post.city'), 'city']]);
    expect(copy.through).to.deep.equal({ where: { '$venue.id$': 1 } });
    expect(copy.include[0]).to.equal(copy.through);
    expect(copy.include[1]).to.equal(separate);

    expect(includes[0].on).to.deep.equal({ city: sql.col('posts.city') });
    expect(includes[0].include).to.deep.equal([through, separate]);
    expect(through).to.deep.equal({ where: { '$posts->venue.id$': 1 } });
  });
});
