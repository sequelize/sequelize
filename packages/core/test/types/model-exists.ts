import type { ExistsOptions } from '@sequelize/core';
import { Model, Op } from '@sequelize/core';
import { expectTypeOf } from 'expect-type';

class User extends Model<{ age: number }> {}

const options: ExistsOptions<{ age: number }> = { where: { age: { [Op.gte]: 18 } } };
expectTypeOf(User.exists()).toEqualTypeOf<Promise<boolean>>();
expectTypeOf(User.withScope('active').exists(options)).toEqualTypeOf<Promise<boolean>>();
expectTypeOf(User.withoutScope().exists({ include: 'tasks' })).toEqualTypeOf<Promise<boolean>>();

// @ts-expect-error -- unknown attribute
User.exists({ where: { height: 3 } });
// @ts-expect-error -- existence checks do not project attributes
User.exists({ attributes: ['age'] });
// @ts-expect-error -- grouping is not supported
User.exists({ group: 'age' });
// @ts-expect-error -- pagination is not supported
User.exists({ limit: 1 });
// @ts-expect-error -- ordering is not supported
User.exists({ order: ['age'] });
