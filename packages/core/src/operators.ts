/**
 * This interface is the type of the {@link Op} object.
 *
 * This type cannot be used directly, use {@link Op} instead.
 */
export interface OpTypes {
  /**
   * Operator -|- (PG range is adjacent to operator)
   *
   * ```ts #adjacent
   * [Op.adjacent]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * -|- [1, 2)
   * ```
   */
  readonly adjacent: unique symbol;
  /**
   * Operator ALL
   *
   * ```ts #all
   * [Op.gt]: { [Op.all]: sql.literal('SELECT 1') }
   * ```
   * In SQL
   * ```sql
   * > ALL (SELECT 1)
   * ```
   */
  readonly all: unique symbol;
  /**
   * Operator AND
   *
   * ```ts #and
   * [Op.and]: { a: 5 }
   * ```
   * In SQL
   * ```sql
   * AND (a = 5)
   * ```
   */
  readonly and: unique symbol;
  /**
   * Operator ANY ARRAY (PG only)
   *
   * ```ts #any
   * [Op.any]: [2, 3]
   * ```
   * In SQL
   * ```sql
   * ANY (ARRAY[2, 3]::INTEGER[])
   * ```
   *
   * Operator LIKE ANY ARRAY (also works for iLike and notLike)
   *
   * ```ts #like-any
   * [Op.like]: { [Op.any]: ['cat', 'hat'] }
   * ```
   * In SQL
   * ```sql
   * LIKE ANY (ARRAY['cat', 'hat'])
   * ```
   */
  readonly any: unique symbol;
  /**
   * Operator BETWEEN
   *
   * ```ts #between
   * [Op.between]: [6, 10]
   * ```
   * In SQL
   * ```sql
   * BETWEEN 6 AND 10
   * ```
   */
  readonly between: unique symbol;
  /**
   * With dialect specific column identifiers (PG in this example)
   *
   * ```ts #col
   * [Op.eq]: { [Op.col]: 'user.organization_id' }
   * ```
   * In SQL
   * ```sql
   * = "user"."organization_id"
   * ```
   */
  readonly col: unique symbol;
  /**
   * Operator <@ (PG array contained by operator)
   *
   * ```ts #contained
   * [Op.contained]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * <@ [1, 2)
   * ```
   */
  readonly contained: unique symbol;
  /**
   * Operator @> (PG array contains operator)
   *
   * ```ts #contains
   * [Op.contains]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * @> [1, 2)
   * ```
   */
  readonly contains: unique symbol;
  /**
   * Operator LIKE
   *
   * ```ts #ends-with
   * [Op.endsWith]: 'hat'
   * ```
   * In SQL
   * ```sql
   * LIKE '%hat'
   * ```
   */
  readonly endsWith: unique symbol;
  /**
   * Operator =
   *
   * ```ts #eq
   * [Op.eq]: 3
   * ```
   * In SQL
   * ```sql
   * = 3
   * ```
   */
  readonly eq: unique symbol;
  /**
   * Operator >
   *
   * ```ts #gt
   * [Op.gt]: 6
   * ```
   * In SQL
   * ```sql
   * > 6
   * ```
   */
  readonly gt: unique symbol;
  /**
   * Operator >=
   *
   * ```ts #gte
   * [Op.gte]: 6
   * ```
   * In SQL
   * ```sql
   * >= 6
   * ```
   */
  readonly gte: unique symbol;

  /**
   * Operator ILIKE (case insensitive) (PG only)
   *
   * ```ts #i-like
   * [Op.iLike]: '%hat'
   * ```
   * In SQL
   * ```sql
   * ILIKE '%hat'
   * ```
   */
  readonly iLike: unique symbol;
  /**
   * Operator IN
   *
   * ```ts #in
   * [Op.in]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * IN [1, 2]
   * ```
   */
  readonly in: unique symbol;
  /**
   * Operator ~* (PG only)
   *
   * ```ts #i-regexp
   * [Op.iRegexp]: '^[h|a|t]'
   * ```
   * In SQL
   * ```sql
   * ~* '^[h|a|t]'
   * ```
   */
  readonly iRegexp: unique symbol;
  /**
   * Operator IS
   *
   * ```ts #is
   * [Op.is]: null
   * ```
   * In SQL
   * ```sql
   * IS null
   * ```
   */
  readonly is: unique symbol;

  /**
   * Operator IS NOT
   *
   * ```ts #is-not
   * [Op.isNot]: null
   * ```
   * In SQL
   * ```sql
   * IS NOT null
   * ```
   */
  readonly isNot: unique symbol;
  /**
   * Null-safe inequality, `IS DISTINCT FROM`. Unlike `Op.ne`, a comparison
   * with NULL is true or false rather than NULL.
   *
   * ```ts #is-distinct-from
   * [Op.isDistinctFrom]: null
   * ```
   * In SQL
   * ```sql
   * IS DISTINCT FROM null
   * ```
   *
   * MySQL and MariaDB have no such operator; Sequelize emits `NOT (a <=> b)`.
   * Oracle emits `DECODE(a, b, 0, 1) = 1`, which treats NULL the same way.
   * SQL Server emits `NOT EXISTS (SELECT a INTERSECT SELECT b)`, and SQLite `a IS NOT b`.
   */
  readonly isDistinctFrom: unique symbol;
  /**
   * Null-safe equality, `IS NOT DISTINCT FROM`. Unlike `Op.eq`, NULL equals NULL.
   *
   * ```ts #is-not-distinct-from
   * [Op.isNotDistinctFrom]: null
   * ```
   * In SQL
   * ```sql
   * IS NOT DISTINCT FROM null
   * ```
   *
   * MySQL and MariaDB emit `a <=> b`. Oracle emits `DECODE(a, b, 1, 0) = 1`.
   * SQL Server emits `EXISTS (SELECT a INTERSECT SELECT b)`, and SQLite `a IS b`.
   */
  readonly isNotDistinctFrom: unique symbol;
  /**
   * Operator LIKE
   *
   * ```ts #like
   * [Op.like]: '%hat'
   * ```
   * In SQL
   * ```sql
   * LIKE '%hat'
   * ```
   */
  readonly like: unique symbol;
  /**
   * Operator <
   *
   * ```ts #lt
   * [Op.lt]: 10
   * ```
   * In SQL
   * ```sql
   * < 10
   * ```
   */
  readonly lt: unique symbol;
  /**
   * Operator <=
   *
   * ```ts #lte
   * [Op.lte]: 10
   * ```
   * In SQL
   * ```sql
   * <= 10
   * ```
   */
  readonly lte: unique symbol;
  /**
   * Operator @@
   *
   * ```ts #match
   * [Op.match]: sql.fn('to_tsquery', 'fat & rat')
   * ```
   * In SQL
   * ```sql
   * @@ to_tsquery('fat & rat')
   * ```
   */
  readonly match: unique symbol;
  /**
   * Operator !=
   *
   * ```ts #ne
   * [Op.ne]: 20
   * ```
   * In SQL
   * ```sql
   * != 20
   * ```
   */
  readonly ne: unique symbol;
  /**
   * Operator &> (PG range does not extend to the left of operator)
   *
   * ```ts #no-extend-left
   * [Op.noExtendLeft]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * &> [1, 2)
   * ```
   */
  readonly noExtendLeft: unique symbol;
  /**
   * Operator &< (PG range does not extend to the right of operator)
   *
   * ```ts #no-extend-right
   * [Op.noExtendRight]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * &< [1, 2)
   * ```
   */
  readonly noExtendRight: unique symbol;
  /**
   * Operator NOT
   *
   * ```ts #not
   * [Op.not]: true
   * ```
   * In SQL
   * ```sql
   * IS NOT TRUE
   * ```
   */
  readonly not: unique symbol;
  /**
   * Operator NOT BETWEEN
   *
   * ```ts #not-between
   * [Op.notBetween]: [11, 15]
   * ```
   * In SQL
   * ```sql
   * NOT BETWEEN 11 AND 15
   * ```
   */
  readonly notBetween: unique symbol;
  /**
   * Operator NOT LIKE
   *
   * ```ts #not-ends-with
   * [Op.notEndsWith]: 'hat'
   * ```
   * In SQL
   * ```sql
   * NOT LIKE '%hat'
   * ```
   */
  readonly notEndsWith: unique symbol;
  /**
   * Operator NOT ILIKE (case insensitive) (PG only)
   *
   * ```ts #not-i-like
   * [Op.notILike]: '%hat'
   * ```
   * In SQL
   * ```sql
   * NOT ILIKE '%hat'
   * ```
   */
  readonly notILike: unique symbol;
  /**
   * Operator NOT IN
   *
   * ```ts #not-in
   * [Op.notIn]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * NOT IN [1, 2]
   * ```
   */
  readonly notIn: unique symbol;
  /**
   * Operator !~* (PG only)
   *
   * ```ts #not-i-regexp
   * [Op.notIRegexp]: '^[h|a|t]'
   * ```
   * In SQL
   * ```sql
   * !~* '^[h|a|t]'
   * ```
   */
  readonly notIRegexp: unique symbol;
  /**
   * Operator NOT LIKE
   *
   * ```ts #not-like
   * [Op.notLike]: '%hat'
   * ```
   * In SQL
   * ```sql
   * NOT LIKE '%hat'
   * ```
   */
  readonly notLike: unique symbol;
  /**
   * Operator NOT REGEXP (MySQL/PG only)
   *
   * ```ts #not-regexp
   * [Op.notRegexp]: '^[h|a|t]'
   * ```
   * In SQL
   * ```sql
   * NOT REGEXP/!~ '^[h|a|t]'
   * ```
   */
  readonly notRegexp: unique symbol;
  /**
   * Operator NOT LIKE
   *
   * ```ts #not-starts-with
   * [Op.notStartsWith]: 'hat'
   * ```
   * In SQL
   * ```sql
   * NOT LIKE 'hat%'
   * ```
   */
  readonly notStartsWith: unique symbol;
  /**
   * Operator LIKE
   *
   * ```ts #not-substring
   * [Op.notSubstring]: 'hat'
   * ```
   * In SQL
   * ```sql
   * NOT LIKE '%hat%'
   * ```
   */
  readonly notSubstring: unique symbol;
  /**
   * Operator OR
   *
   * ```ts #or
   * [Op.or]: [{ a: 5 }, { a: 6 }]
   * ```
   * In SQL
   * ```sql
   * (a = 5 OR a = 6)
   * ```
   */
  readonly or: unique symbol;
  /**
   * Operator && (PG array overlap operator)
   *
   * ```ts #overlap
   * [Op.overlap]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * && [1, 2)
   * ```
   */
  readonly overlap: unique symbol;
  /**
   * Operator REGEXP (MySQL/PG only)
   *
   * ```ts #regexp
   * [Op.regexp]: '^[h|a|t]'
   * ```
   * In SQL
   * ```sql
   * REGEXP/~ '^[h|a|t]'
   * ```
   */
  readonly regexp: unique symbol;
  /**
   * Operator LIKE
   *
   * ```ts #starts-with
   * [Op.startsWith]: 'hat'
   * ```
   * In SQL
   * ```sql
   * LIKE 'hat%'
   * ```
   */
  readonly startsWith: unique symbol;
  /**
   * Operator << (PG range strictly left of operator)
   *
   * ```ts #strict-left
   * [Op.strictLeft]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * << [1, 2)
   * ```
   */
  readonly strictLeft: unique symbol;
  /**
   * Operator >> (PG range strictly right of operator)
   *
   * ```ts #strict-right
   * [Op.strictRight]: [1, 2]
   * ```
   * In SQL
   * ```sql
   * >> [1, 2)
   * ```
   */
  readonly strictRight: unique symbol;
  /**
   * Operator LIKE
   *
   * ```ts #substring
   * [Op.substring]: 'hat'
   * ```
   * In SQL
   * ```sql
   * LIKE '%hat%'
   * ```
   */
  readonly substring: unique symbol;
  /**
   * Operator VALUES
   *
   * ```ts #values
   * [Op.values]: [4, 5, 6]
   * ```
   * In SQL
   * ```sql
   * VALUES (4), (5), (6)
   * ```
   */
  readonly values: unique symbol;
  /**
   * Operator ?|
   *
   * ```ts #any-key-exists
   * [Op.anyKeyExists]: ['a', 'b']
   * ```
   * In SQL
   * ```sql
   * ?| ARRAY['a', 'b']
   * ```
   */
  readonly anyKeyExists: unique symbol;
  /**
   * Operator ?&
   *
   * ```ts #all-keys-exist
   * [Op.allKeysExist]: ['a', 'b']
   * ```
   * In SQL
   * ```sql
   * ?& ARRAY['a', 'b']
   * ```
   */
  readonly allKeysExist: unique symbol;
}

// Note: These symbols are registered in the Global Symbol Registry
//  to counter bugs when two different versions of this library are loaded
//  Source issue: https://github.com/sequelize/sequelize/issues/8663
// This is not an endorsement of having two different versions of the library loaded at the same time,
//  a lot more is going to silently break if you do this.
export const Op: OpTypes = {
  eq: Symbol.for('eq'),
  ne: Symbol.for('ne'),
  gte: Symbol.for('gte'),
  gt: Symbol.for('gt'),
  lte: Symbol.for('lte'),
  lt: Symbol.for('lt'),
  not: Symbol.for('not'),
  is: Symbol.for('is'),
  isNot: Symbol.for('isNot'),
  isDistinctFrom: Symbol.for('isDistinctFrom'),
  isNotDistinctFrom: Symbol.for('isNotDistinctFrom'),
  in: Symbol.for('in'),
  notIn: Symbol.for('notIn'),
  like: Symbol.for('like'),
  notLike: Symbol.for('notLike'),
  iLike: Symbol.for('iLike'),
  notILike: Symbol.for('notILike'),
  startsWith: Symbol.for('startsWith'),
  notStartsWith: Symbol.for('notStartsWith'),
  endsWith: Symbol.for('endsWith'),
  notEndsWith: Symbol.for('notEndsWith'),
  substring: Symbol.for('substring'),
  notSubstring: Symbol.for('notSubstring'),
  regexp: Symbol.for('regexp'),
  notRegexp: Symbol.for('notRegexp'),
  iRegexp: Symbol.for('iRegexp'),
  notIRegexp: Symbol.for('notIRegexp'),
  between: Symbol.for('between'),
  notBetween: Symbol.for('notBetween'),
  overlap: Symbol.for('overlap'),
  contains: Symbol.for('contains'),
  contained: Symbol.for('contained'),
  adjacent: Symbol.for('adjacent'),
  strictLeft: Symbol.for('strictLeft'),
  strictRight: Symbol.for('strictRight'),
  noExtendRight: Symbol.for('noExtendRight'),
  noExtendLeft: Symbol.for('noExtendLeft'),
  and: Symbol.for('and'),
  or: Symbol.for('or'),
  any: Symbol.for('any'),
  all: Symbol.for('all'),
  values: Symbol.for('values'),
  col: Symbol.for('col'),
  match: Symbol.for('match'),
  anyKeyExists: Symbol.for('anyKeyExists'),
  allKeysExist: Symbol.for('allKeysExist'),
} as OpTypes;
