import type {
  Attributes,
  CreationOptional,
  ForeignKey,
  InferAttributes,
  InferCreationAttributes,
  ModelAttributes,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { expectTypeOf } from 'expect-type';
import { sequelize } from './connection.js';

class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
  declare deletedAt: Date | null;
  declare companyId: ForeignKey<number | null>;
}

expectTypeOf(
  sequelize.define<User>('User', { name: DataTypes.STRING }, { paranoid: true }),
).toEqualTypeOf<ModelStatic<User>>();
expectTypeOf(User.init({ name: DataTypes.STRING }, { sequelize, paranoid: true })).toEqualTypeOf<
  typeof User
>();

// the attributes can still be configured
const attributes = {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: DataTypes.STRING,
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
  deletedAt: DataTypes.DATE,
  companyId: DataTypes.INTEGER,
};
sequelize.define<User>('User', attributes);
User.init(attributes, { sequelize });

// @ts-expect-error -- "name" is missing
sequelize.define<User>('User', {});
// @ts-expect-error -- "name" is missing
User.init({}, { sequelize });
// @ts-expect-error -- "nickname" is not an attribute
sequelize.define<User>('User', { name: DataTypes.STRING, nickname: DataTypes.STRING });
// @ts-expect-error -- "nickname" is not an attribute
User.init({ name: DataTypes.STRING, nickname: DataTypes.STRING }, { sequelize });
// @ts-expect-error -- "id" must be a data type
sequelize.define<User>('User', { name: DataTypes.STRING, id: 1 });

interface Session extends Model<InferAttributes<Session>, InferCreationAttributes<Session>> {
  id: string;
}

// @ts-expect-error -- "id" is only added as a number
sequelize.define<Session>('Session', {});

interface Article extends Model<InferAttributes<Article>, InferCreationAttributes<Article>> {
  publishedAt: CreationOptional<Date>;
}

// @ts-expect-error -- "publishedAt" is not a default timestamp name
sequelize.define<Article>('Article', {}, { createdAt: 'publishedAt' });

interface Event extends Model<InferAttributes<Event>, InferCreationAttributes<Event>> {
  createdAt: string;
}

// @ts-expect-error -- "createdAt" is only added as a Date
sequelize.define<Event>('Event', {});

class Document extends Model<InferAttributes<Document>, InferCreationAttributes<Document>> {
  declare title: string;
  declare version: CreationOptional<number>;
}

sequelize.define<Document>('Document', { title: DataTypes.STRING }, { version: true });
Document.init({ title: DataTypes.STRING }, { sequelize, version: true });

interface Release extends Model<InferAttributes<Release>, InferCreationAttributes<Release>> {
  version: number;
}

// @ts-expect-error -- "version" is only added if it is CreationOptional
sequelize.define<Release>('Release', {});

interface Shape extends Model<{ name: string; radius: number } | { name: string; width: number }> {}

sequelize.define<Shape>('Shape', { name: DataTypes.STRING, radius: DataTypes.INTEGER });
sequelize.define<Shape>('Shape', { name: DataTypes.STRING, width: DataTypes.INTEGER });
// @ts-expect-error -- "radius" or "width" is missing
sequelize.define<Shape>('Shape', { name: DataTypes.STRING });

export function defineGeneric<M extends Model>(attributes: ModelAttributes<M, Attributes<M>>) {
  return sequelize.define<M>('Generic', attributes);
}

// a model without attribute types accepts any attribute
expectTypeOf(
  sequelize.define('Untyped', { id: DataTypes.STRING, name: DataTypes.STRING }),
).toEqualTypeOf<ModelStatic>();
// @ts-expect-error -- "name" must be a data type
sequelize.define('Untyped', { name: 1 });
