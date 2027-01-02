import type {
  Attributes,
  CreationAttributes,
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  ModelStatic,
  NonAttribute,
  Range,
  WhereOperators,
} from '@sequelize/core';
import { DataTypes, Model, Op, sql } from '@sequelize/core';
import { Attribute, AutoIncrement, Default, PrimaryKey } from '@sequelize/core/decorators-legacy';
import { Profile, Project, sequelize, Task, User } from './_setup.js';

type Values = WhereOperators<number> | WhereOperators<number[]> | WhereOperators<boolean | null>;

export const values: Values[] = [
  // #region eq
  { [Op.eq]: 6 }, // = 6
  { [Op.eq]: [6, 7] }, // = ARRAY[6, 7]
  { [Op.eq]: null }, // IS NULL
  { [Op.eq]: true }, // = true
  { [Op.eq]: sql.literal('raw sql') }, // = raw sql
  { [Op.eq]: sql.col('column') }, // = "column"
  { [Op.eq]: sql.fn('NOW') }, // = NOW()
  // #endregion eq

  // #region ne
  { [Op.ne]: 20 }, // != 20
  { [Op.ne]: [20, 21] }, // != ARRAY[20, 21]
  { [Op.ne]: null }, // IS NOT NULL
  { [Op.ne]: true }, // != true
  { [Op.ne]: sql.literal('raw sql') }, // != raw sql
  { [Op.ne]: sql.col('column') }, // != "column"
  { [Op.ne]: sql.fn('NOW') }, // != NOW()
  // #endregion ne

  // #region is
  { [Op.is]: null }, // IS NULL
  { [Op.is]: true }, // IS true
  { [Op.is]: sql.literal('value') }, // IS value
  // #endregion is
  { [Op.isNot]: null }, // IS NOT NULL #line is-not

  { [Op.gte]: 6 }, // >= 6 #line gte
  { [Op.lte]: 10 }, // <= 10 #line lte
  { [Op.lt]: 10 }, // < 10 #line lt
  { [Op.gt]: 6 }, // > 6 #line gt
  { [Op.between]: [6, 10] }, // BETWEEN 6 AND 10 #line between
  { [Op.notBetween]: [11, 15] }, // NOT BETWEEN 11 AND 15 #line not-between
  { [Op.in]: [1, 2] }, // IN (1, 2) #line in
  { [Op.notIn]: [1, 2] }, // NOT IN (1, 2) #line not-in
];

export const strings: Array<WhereOperators<string>> = [
  // #region like
  { [Op.like]: '%hat' }, // LIKE '%hat'
  { [Op.like]: { [Op.any]: ['cat', 'hat'] } }, // LIKE ANY (ARRAY['cat', 'hat']::VARCHAR(255)[])
  // #endregion like

  // #region not-like
  { [Op.notLike]: '%hat' }, // NOT LIKE '%hat'
  { [Op.notLike]: { [Op.any]: ['cat', 'hat'] } }, // NOT LIKE ANY (ARRAY['cat', 'hat']::VARCHAR(255)[])
  // #endregion not-like

  // #region i-like
  { [Op.iLike]: '%hat' }, // ILIKE '%hat'
  { [Op.iLike]: { [Op.any]: ['cat', 'hat'] } }, // ILIKE ANY (ARRAY['cat', 'hat']::VARCHAR(255)[])
  // #endregion i-like

  // #region not-i-like
  { [Op.notILike]: '%hat' }, // NOT ILIKE '%hat'
  { [Op.notILike]: { [Op.any]: ['cat', 'hat'] } }, // NOT ILIKE ANY (ARRAY['cat', 'hat']::VARCHAR(255)[])
  // #endregion not-i-like

  { [Op.regexp]: '^[h|a|t]' }, // ~ '^[h|a|t]' #line regexp
  { [Op.notRegexp]: '^[h|a|t]' }, // !~ '^[h|a|t]' #line not-regexp
  { [Op.iRegexp]: '^[h|a|t]' }, // ~* '^[h|a|t]' #line i-regexp
  { [Op.notIRegexp]: '^[h|a|t]' }, // !~* '^[h|a|t]' #line not-i-regexp
  { [Op.match]: sql.fn('to_tsquery', 'fat & rat') }, // @@ to_tsquery('fat & rat') #line match
];

export const arrays: Array<WhereOperators<number[]>> = [
  { [Op.overlap]: [1, 2] }, // && ARRAY[1, 2] #line overlap
  { [Op.contains]: [1, 2] }, // @> ARRAY[1, 2] #line contains
  { [Op.contained]: [1, 2] }, // <@ ARRAY[1, 2] #line contained
];

export const ranges: Array<WhereOperators<Range<number>>> = [
  { [Op.strictLeft]: [1, 2] }, // << '[1,2)'::int4range #line strict-left
  { [Op.strictRight]: [1, 2] }, // >> '[1,2)'::int4range #line strict-right
  { [Op.noExtendLeft]: [1, 2] }, // &> '[1,2)'::int4range #line no-extend-left
  { [Op.noExtendRight]: [1, 2] }, // &< '[1,2)'::int4range #line no-extend-right
  { [Op.adjacent]: [1, 2] }, // -|- '[1,2)'::int4range #line adjacent
];

export const json: Array<WhereOperators<object>> = [
  { [Op.anyKeyExists]: ['a', 'b'] }, // ?| ARRAY['a', 'b'] #line any-key-exists
  { [Op.allKeysExist]: ['a', 'b'] }, // ?& ARRAY['a', 'b'] #line all-keys-exist
];

export async function findAll() {
  // #region attributes-include
  await User.findAll({
    attributes: { include: [[sql.literal('COUNT(id)'), 'total']] },
  });
  // #endregion attributes-include

  // #region attributes-exclude
  await User.findAll({
    attributes: { exclude: ['password'] },
  });
  // #endregion attributes-exclude

  // #region order
  await User.findAll({
    order: [['username', 'DESC']],
  });
  // #endregion order

  // #region limit
  // in the following query, `limit` only affects the "User" model.
  // This will return 2 users, each including all of their tasks.
  await User.findAll({
    limit: 2,
    include: ['tasks'],
  });
  // #endregion limit

  // #region limit-without-sub-query
  // in the following query, `limit` affects the total number of returned values, eager-loaded associations included.
  // This may return 2 users, each with one task,
  //  or 1 user with 2 tasks.
  await User.findAll({
    limit: 2,
    include: ['tasks'],
    subQuery: false,
  });
  // #endregion limit-without-sub-query

  // #region find-all
  await Task.findAll({
    where: {
      userId: 42,
      title: 'cake',
    },
  });
  // #endregion find-all
}

export async function findAndCountAll() {
  // #region find-and-count-all
  const result = await Task.findAndCountAll({
    where: { userId: 42 },
    limit: 12,
    offset: 12,
  });
  // #endregion find-and-count-all

  // #region find-and-count-all-include
  await User.findAndCountAll({
    include: [{ model: Profile, required: true }],
    limit: 3,
  });
  // #endregion find-and-count-all-include

  // #region find-and-count-all-group
  await Task.findAndCountAll({
    group: 'userId',
  });
  // #endregion find-and-count-all-group
}

class Post extends Model<InferAttributes<Post>> {
  declare id: number;
  declare likes: number;
  declare shares: number;
}

export async function increment(post: Post) {
  // #region increment
  await Post.increment('likes', { where: { id: 1 } });
  // #endregion increment

  // #region increment-by
  await Post.increment(['likes', 'shares'], { by: 2, where: { id: 1 } });
  // #endregion increment-by

  // #region increment-values
  // `by` cannot be used, as each attribute specifies its own value
  await Post.increment({ likes: 42, shares: -1 }, { where: { id: 1 } });
  // #endregion increment-values

  // #region instance-increment
  // increment likes by 1
  await post.increment('likes');
  // increment likes and shares by 2
  await post.increment(['likes', 'shares'], { by: 2 });
  // increment likes by 42, and shares by 1.
  // `by` is ignored, since each attribute has its own value
  await post.increment({ likes: 42, shares: 1 }, { by: 2 });
  // #endregion instance-increment

  // #region instance-decrement
  // decrement likes by 1
  await post.decrement('likes');
  // decrement likes and shares by 2
  await post.decrement(['likes', 'shares'], { by: 2 });
  // decrement likes by 42, and shares by 1.
  // `by` is ignored, since each attribute has its own value
  await post.decrement({ likes: 42, shares: 1 }, { by: 2 });
  // #endregion instance-decrement
}

export function associations() {
  // #region has-one
  User.hasOne(Profile);
  // #endregion has-one

  // #region belongs-to
  Profile.belongsTo(User);
  // #endregion belongs-to

  // #region has-many
  User.hasMany(Task);
  // #endregion has-many

  // #region belongs-to-many
  // Automatically generated join model
  User.belongsToMany(Project, { through: 'UserProjects' });

  // Join model with additional attributes
  const UserProjects = sequelize.define('UserProjects', {
    started: DataTypes.BOOLEAN,
  });
  User.belongsToMany(Project, { through: UserProjects });
  // #endregion belongs-to-many
}

export function inferAttributes() {
  // #region infer-attributes
  // listed attributes will be 'id' & 'firstName'.
  class User extends Model<InferAttributes<User>> {
    declare id: number;
    declare firstName: string;
  }
  // #endregion infer-attributes
}

export function inferAttributesOmit() {
  // #region infer-attributes-omit
  // listed attributes will be 'id' & 'firstName'.
  // we're excluding the `name` getter & `projects` attribute using the `omit` option.
  class User extends Model<InferAttributes<User, { omit: 'name' | 'projects' }>> {
    declare id: number;
    declare firstName: string;

    // this is a getter, not an attribute. It should not be listed in attributes.
    get name(): string {
      return this.firstName;
    }

    // this is an association, it should not be listed in attributes
    declare projects?: Project[];
  }
  // #endregion infer-attributes-omit
}

export function inferAttributesNonAttribute() {
  // #region infer-attributes-non-attribute
  // listed attributes will be 'id' & 'firstName'.
  // we're excluding the `name` getter & `projects` attribute using the `NonAttribute` branded type.
  class User extends Model<InferAttributes<User>> {
    declare id: number;
    declare firstName: string;

    // this is a getter, not an attribute. It should not be listed in attributes.
    get name(): NonAttribute<string> {
      return this.firstName;
    }

    // this is an association, it should not be listed in attributes
    declare projects?: NonAttribute<Project[]>;
  }
  // #endregion infer-attributes-non-attribute
}

export function creationOptional() {
  // #region creation-optional
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.INTEGER)
    @PrimaryKey
    @AutoIncrement
    declare internalId: CreationOptional<number>;

    @Attribute(DataTypes.STRING)
    @Default('John Doe')
    declare name: CreationOptional<string>;
  }
  // #endregion creation-optional
}

export function inferCreationAttributes() {
  // #region infer-creation-attributes
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    // this attribute is optional in Model#create
    declare id: CreationOptional<number>;

    // this attribute is mandatory in Model#create
    declare name: string;
  }
  // #endregion infer-creation-attributes
}

export function generatedAs() {
  // #region generated-as
  sequelize.define('LineItem', {
    price: DataTypes.INTEGER,
    quantity: DataTypes.INTEGER,
    total: {
      type: DataTypes.INTEGER,
      generatedAs: sql`${sql.attribute('price')} * ${sql.attribute('quantity')}`,
    },
  });
  // #endregion generated-as
}

export function generatedAsDependsOn() {
  // #region generated-as-depends-on
  const Customer = sequelize.define('Customer', {
    // the most recent order of a customer
    lastOrderId: {
      type: DataTypes.INTEGER,
      generatedAs: {
        expression: sql`(SELECT max(id) FROM "Orders" WHERE "customerId" = ${sql.attribute('id')})`,
        dependsOn: ['orders'],
      },
    },
  });
  const Order = sequelize.define('Order', {});
  Customer.hasMany(Order, { as: 'orders', foreignKey: 'customerId' });
  // #endregion generated-as-depends-on
}

// #region creation-attributes
function buildModel<M extends Model>(
  modelClass: ModelStatic<M>,
  attributes: CreationAttributes<M>,
): M {
  return modelClass.build(attributes);
}
// #endregion creation-attributes

// #region attributes
function getValue<M extends Model>(instance: M, attribute: keyof Attributes<M>): unknown {
  return instance.get(attribute);
}
// #endregion attributes
