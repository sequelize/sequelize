import type {
  BelongsToGetAssociationMixin,
  CreationOptional,
  HasManyAddAssociationMixin,
  HasManyAddAssociationsMixin,
  HasManyGetAssociationsMixin,
  HasManySetAssociationsMixin,
  InferAttributes,
  InferCreationAttributes,
} from '@sequelize/core';
import { Model } from '@sequelize/core';

class Picture extends Model<InferAttributes<Picture>, InferCreationAttributes<Picture>> {
  declare id: CreationOptional<number>;
  declare format: string;
  declare uid: CreationOptional<number>;
}

class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<number>;

  declare addPicture: HasManyAddAssociationMixin<Picture, Picture['id']>;
  declare addPictures: HasManyAddAssociationsMixin<Picture, Picture['id']>;
  declare getPictures: HasManyGetAssociationsMixin<Picture>;
  declare getProfilePicture: BelongsToGetAssociationMixin<Picture>;
  declare setPictures: HasManySetAssociationsMixin<Picture, Picture['id']>;
}

export async function alias(user: User) {
  // #region alias
  User.hasMany(Picture);
  User.belongsTo(Picture, { as: 'ProfilePicture', foreignKeyConstraints: false });

  await user.getPictures(); // gets you all pictures
  await user.getProfilePicture(); // gets you only the profile picture

  await User.findAll({
    include: [
      { model: Picture }, // load all pictures
      { model: Picture, as: 'ProfilePicture' }, // load the profile picture.
      // Notice that the spelling must be the exact same as the one in the association
    ],
  });
  // #endregion alias
}

export function foreignKey() {
  // #region foreign-key
  User.hasMany(Picture, { foreignKey: 'uid' });
  // #endregion foreign-key

  // #region foreign-key-options
  User.hasMany(Picture, {
    foreignKey: {
      name: 'uid',
      allowNull: false,
    },
  });
  // #endregion foreign-key-options
}

export async function mixins(user: User, picture1: Picture, picture2: Picture) {
  // #region get-pictures
  await user.getPictures({
    where: {
      format: 'jpg',
    },
  });
  // #endregion get-pictures

  // #region add-pictures
  await user.addPicture(picture1); // Add a single picture
  await user.setPictures([picture1, picture2]); // Associate user with ONLY these two picture, all other associations will be deleted
  await user.addPictures([picture1, picture2]); // Associate user with these two pictures, but don't touch any current associations
  // #endregion add-pictures
}

export async function addByPrimaryKey(user: User, pictureId: number) {
  // #region add-by-primary-key
  await user.addPicture(pictureId); // Here pictureId is just an integer, representing the primary key of the picture
  // #endregion add-by-primary-key
}
