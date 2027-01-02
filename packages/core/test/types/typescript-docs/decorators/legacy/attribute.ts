import type { CreationOptional, InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { DataTypes, Model, sql } from '@sequelize/core';
import {
  AllowNull,
  Attribute,
  AutoIncrement,
  ColumnName,
  Default,
  GeneratedAs,
  NotNull,
  PrimaryKey,
  Unique,
} from '@sequelize/core/decorators-legacy';

export function attribute() {
  // #region attribute
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.STRING)
    declare firstName: string | null;
  }
  // #endregion attribute
}

export function attributeOptions() {
  // #region attribute-options
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute({
      type: DataTypes.STRING,
      allowNull: false,
    })
    declare firstName: string;
  }
  // #endregion attribute-options
}

export function unique() {
  // #region unique
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.STRING)
    @Unique
    declare firstName: string;
  }
  // #endregion unique
}

export function compositeUnique() {
  // #region composite-unique
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.STRING)
    @Unique('firstName-lastName')
    declare firstName: string;

    @Attribute(DataTypes.STRING)
    @Unique('firstName-lastName')
    declare lastName: string;
  }
  // #endregion composite-unique
}

export function allowNull() {
  // #region allow-null
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.STRING)
    @AllowNull
    declare firstName: string | null;
  }
  // #endregion allow-null
}

export function notNull() {
  // #region not-null
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.STRING)
    @NotNull
    declare firstName: string;
  }
  // #endregion not-null
}

export function primaryKey() {
  // #region primary-key
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.INTEGER)
    @PrimaryKey
    declare id: number;
  }
  // #endregion primary-key
}

export function autoIncrement() {
  // #region auto-increment
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.INTEGER)
    @PrimaryKey
    @AutoIncrement
    declare id: number;
  }
  // #endregion auto-increment
}

export function defaultValue() {
  // #region default
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.STRING)
    @Default('John Doe')
    declare firstName: string;
  }
  // #endregion default
}

export function columnName() {
  // #region column-name
  class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    @Attribute(DataTypes.STRING)
    @ColumnName('first_name')
    declare firstName: string;
  }
  // #endregion column-name
}

export function generatedAs() {
  // #region generated-as
  class LineItem extends Model<InferAttributes<LineItem>, InferCreationAttributes<LineItem>> {
    @Attribute(DataTypes.INTEGER)
    declare price: number;

    @Attribute(DataTypes.INTEGER)
    declare quantity: number;

    @Attribute(DataTypes.STRING)
    declare sku: string;

    @Attribute(DataTypes.INTEGER)
    @GeneratedAs(sql`${sql.attribute('price')} * ${sql.attribute('quantity')}`)
    declare total: CreationOptional<number>;

    // computed when read instead of stored
    @Attribute(DataTypes.STRING)
    @GeneratedAs({ expression: sql`lower(${sql.attribute('sku')})`, stored: false })
    declare normalizedSku: CreationOptional<string>;
  }
  // #endregion generated-as
}
