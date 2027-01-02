import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, InstanceError, Model } from '@sequelize/core';
import {
  Attribute,
  BelongsToMany,
  HasMany,
  HasOne,
  NotNull,
} from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../../support.js';

describe('Saving included instances without the key of their association', () => {
  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    class Post extends Model<InferAttributes<Post>, InferCreationAttributes<Post>> {
      declare id: CreationOptional<number>;

      declare userCode: CreationOptional<string | null>;

      declare author?: NonAttribute<User>;
    }

    class Profile extends Model<InferAttributes<Profile>, InferCreationAttributes<Profile>> {
      declare id: CreationOptional<number>;
      declare userCode: CreationOptional<string | null>;
    }

    class Tag extends Model<InferAttributes<Tag>, InferCreationAttributes<Tag>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      declare code: string | null;
    }

    class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.STRING)
      @NotNull
      declare name: string;

      @Attribute(DataTypes.STRING)
      declare code: CreationOptional<string | null>;

      @HasMany(() => Post, {
        foreignKey: 'userCode',
        sourceKey: 'code',
        inverse: 'author',
        foreignKeyConstraints: false,
      })
      declare posts?: NonAttribute<Post[]>;

      @HasOne(() => Profile, {
        foreignKey: 'userCode',
        sourceKey: 'code',
        foreignKeyConstraints: false,
      })
      declare profile?: NonAttribute<Profile>;

      @BelongsToMany(() => Tag, {
        through: 'UserTag',
        sourceKey: 'code',
        targetKey: 'code',
        foreignKeyConstraints: false,
        inverse: { as: 'users', foreignKeyConstraints: false },
      })
      declare tags?: NonAttribute<Tag[]>;
    }

    sequelize.addModels([User, Post, Profile, Tag]);
    await sequelize.sync({ force: true });

    return { Post, Profile, Tag, User };
  });

  const methods = {
    create: async (model: any, values: object, options: object) => model.create(values, options),
    bulkCreate: async (model: any, values: object, options: object) =>
      model.bulkCreate([values], options),
  };

  for (const [name, save] of Object.entries(methods)) {
    describe(`Model.${name}`, () => {
      for (const [as, modelName, value] of [
        ['posts', 'Post', [{}]],
        ['profile', 'Profile', {}],
        ['tags', 'Tag', [{ code: 'a' }]],
      ] as const) {
        it(`throws if the source key of "${as}" is not known`, async () => {
          await expect(
            save(vars.User, { name: 'Alice', code: null, [as]: value }, { include: [as] }),
          ).to.be.rejectedWith(
            InstanceError,
            `Cannot save the association "User.${as}", because the "code" of a saved "User" is not known.`,
          );

          expect(await sequelize.models.getOrThrow(modelName).count()).to.equal(0);
        });
      }

      it('throws if the target key of a BelongsTo association is not known', async () => {
        await expect(
          save(vars.Post, { author: { name: 'Alice', code: null } }, { include: ['author'] }),
        ).to.be.rejectedWith(
          InstanceError,
          'Cannot save the association "Post.author", because the "code" of a saved "User" is not known.',
        );

        expect(await vars.Post.count()).to.equal(0);
      });

      it('throws if the target key of a BelongsToMany association is not known', async () => {
        await expect(
          save(
            vars.User,
            { name: 'Alice', code: 'alice', tags: [{ code: null }] },
            { include: ['tags'] },
          ),
        ).to.be.rejectedWith(
          InstanceError,
          'Cannot save the association "User.tags", because the "code" of a saved "Tag" is not known.',
        );
      });

      it('does not need the key if there is no included instance', async () => {
        await save(vars.User, { name: 'Alice' }, { include: ['posts', 'profile', 'tags'] });

        expect(await vars.User.count()).to.equal(1);
      });
    });
  }
});
