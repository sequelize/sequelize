import type { CreationOptional, InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { Attribute, NotNull, Unique } from '@sequelize/core/decorators-legacy';
import { sequelize } from '../../../../support';

class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<number>;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare email: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare username: string;
}

sequelize.addModels([User]);

export async function upsertBasic() {
  const [user, created] = await User.upsert({ email: 'jane@example.com', username: 'jane' }); // #line upsert-basic

  return [user, created] as const;
}

export async function upsertByUsername() {
  // #region upsert-by-username
  await User.upsert(
    { email: 'jane.doe@example.com', username: 'jane' },
    { conflictFields: ['username'] },
  );
  // #endregion upsert-by-username
}
