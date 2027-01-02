import type {
  CreationOptional,
  FindOptions,
  InferAttributes,
  InferCreationAttributes,
  ModelStatic,
} from '@sequelize/core';
import { Model } from '@sequelize/core';
import { expectTypeOf } from 'expect-type';

class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<number>;
  declare name: string;
}

User.beforeCreate(user => {
  expectTypeOf(user).toEqualTypeOf<User>();
  user.name = 'Zoe';
});

User.beforeCreate('named', (user: User) => {
  user.name = 'Zoe';
});

User.beforeBulkCreate(users => {
  expectTypeOf(users).toEqualTypeOf<User[]>();
});

User.beforeFind(options => {
  options.where = { name: 'Zoe' };
});

User.afterFind((users, options) => {
  expectTypeOf(users).toEqualTypeOf<readonly User[] | User | null>();
  expectTypeOf(options).toEqualTypeOf<FindOptions<InferAttributes<User>>>();
});

const listener = (user: User) => {
  user.name = 'Zoe';
};

expectTypeOf(User.addHook('beforeSave', listener)).toEqualTypeOf<typeof User>();
User.addHook('beforeSave', 'named', listener);
User.removeHook('beforeSave', listener);
User.removeHook('beforeSave', 'named');

// @ts-expect-error -- "nickname" is not an attribute of User
User.beforeCreate(user => user.nickname);

const UserStatic = User as ModelStatic<User>;
UserStatic.beforeCreate(user => {
  expectTypeOf(user).toEqualTypeOf<User>();
});

declare const AnyModel: ModelStatic;
AnyModel.beforeCreate(instance => {
  expectTypeOf(instance).toEqualTypeOf<Model>();
});

declare const AbstractModel: typeof Model;
AbstractModel.beforeCreate('named', instance => {
  expectTypeOf(instance).toEqualTypeOf<Model>();
});
AbstractModel.removeHook('beforeCreate', 'named');

abstract class BaseModel<M extends BaseModel<M>> extends Model<
  InferAttributes<M>,
  InferCreationAttributes<M>
> {
  declare name: string;

  static registerHooks() {
    this.beforeCreate(instance => {
      expectTypeOf(instance.name).toEqualTypeOf<string>();
    });
    this.addHook('beforeSave', instance => {
      expectTypeOf(instance.name).toEqualTypeOf<string>();
    });
  }
}

BaseModel.registerHooks();
