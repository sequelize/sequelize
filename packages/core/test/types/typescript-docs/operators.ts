import type { Range, WhereOperators, WhereOptions } from '@sequelize/core';
import { Op, sql } from '@sequelize/core';

export const attributes: WhereOptions<{ a: number; active: boolean }> = [
  {
    [Op.and]: { a: 5 }, // #line and
    [Op.or]: [{ a: 5 }, { a: 6 }], // #line or
    active: {
      [Op.not]: true, // #line not
    },
  },
];

export const numbers: WhereOperators<number> = {
  [Op.eq]: 3, // #line eq
  [Op.ne]: 20, // #line ne
  [Op.gt]: 6, // #line gt
  [Op.gte]: 6, // #line gte
  [Op.lt]: 10, // #line lt
  [Op.lte]: 10, // #line lte
  [Op.in]: [1, 2], // #line in
  [Op.notIn]: [1, 2], // #line not-in
  [Op.between]: [6, 10], // #line between
  [Op.notBetween]: [11, 15], // #line not-between
};

export const all: WhereOperators<number> = {
  [Op.gt]: { [Op.all]: sql.literal('SELECT 1') }, // #line all
  [Op.eq]: {
    [Op.any]: [2, 3], // #line any
  },
  [Op.ne]: {
    [Op.any]: {
      [Op.values]: [4, 5, 6], // #line values
    },
  },
};

export const booleans: WhereOperators<boolean | null> = {
  [Op.is]: null, // #line is
  [Op.isNot]: null, // #line is-not
  [Op.isDistinctFrom]: null, // #line is-distinct-from
  [Op.isNotDistinctFrom]: null, // #line is-not-distinct-from
};

export const strings: WhereOperators<string> = {
  [Op.like]: '%hat', // #line like
  [Op.notLike]: '%hat', // #line not-like
  [Op.iLike]: '%hat', // #line i-like
  [Op.notILike]: '%hat', // #line not-i-like
  [Op.regexp]: '^[h|a|t]', // #line regexp
  [Op.notRegexp]: '^[h|a|t]', // #line not-regexp
  [Op.iRegexp]: '^[h|a|t]', // #line i-regexp
  [Op.notIRegexp]: '^[h|a|t]', // #line not-i-regexp
  [Op.startsWith]: 'hat', // #line starts-with
  [Op.notStartsWith]: 'hat', // #line not-starts-with
  [Op.endsWith]: 'hat', // #line ends-with
  [Op.notEndsWith]: 'hat', // #line not-ends-with
  [Op.substring]: 'hat', // #line substring
  [Op.notSubstring]: 'hat', // #line not-substring
};

export const likeAny: WhereOperators<string> = {
  [Op.like]: { [Op.any]: ['cat', 'hat'] }, // #line like-any
  [Op.eq]: { [Op.col]: 'user.organization_id' }, // #line col
};

export const ranges: WhereOperators<Range<number>> = {
  [Op.contains]: [1, 2], // #line contains
  [Op.contained]: [1, 2], // #line contained
  [Op.overlap]: [1, 2], // #line overlap
  [Op.adjacent]: [1, 2], // #line adjacent
  [Op.strictLeft]: [1, 2], // #line strict-left
  [Op.strictRight]: [1, 2], // #line strict-right
  [Op.noExtendLeft]: [1, 2], // #line no-extend-left
  [Op.noExtendRight]: [1, 2], // #line no-extend-right
};

export const json: WhereOperators<object> = {
  [Op.anyKeyExists]: ['a', 'b'], // #line any-key-exists
  [Op.allKeysExist]: ['a', 'b'], // #line all-keys-exist
};

export const textSearch: WhereOperators<string> = {
  [Op.match]: sql.fn('to_tsquery', 'fat & rat'), // #line match
};
