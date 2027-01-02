import type {
  BelongsToManyAddAssociationsMixin,
  BelongsToManyCountAssociationsMixin,
  BelongsToManyCreateAssociationMixin,
  BelongsToManyGetAssociationsMixin,
  BelongsToManyHasAssociationsMixin,
  BelongsToManyRemoveAssociationsMixin,
  BelongsToManySetAssociationsMixin,
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import {
  Attribute,
  AutoIncrement,
  BelongsToMany,
  PrimaryKey,
} from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

describe('belongsToMany Mixins', () => {
  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    class Article extends Model<InferAttributes<Article>, InferCreationAttributes<Article>> {
      declare id: CreationOptional<number>;

      @BelongsToMany(() => User, { through: 'UserArticle' })
      declare authors?: User[];

      declare getAuthors: BelongsToManyGetAssociationsMixin<User>;
      declare setAuthors: BelongsToManySetAssociationsMixin<User, User['id']>;
      declare addAuthors: BelongsToManyAddAssociationsMixin<User, User['id']>;
      declare removeAuthors: BelongsToManyRemoveAssociationsMixin<User, User['id']>;
      declare createAuthor: BelongsToManyCreateAssociationMixin<User>;
      declare hasAuthors: BelongsToManyHasAssociationsMixin<User, User['id']>;
      declare countAuthors: BelongsToManyCountAssociationsMixin<User>;
    }

    class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
      declare id: CreationOptional<number>;
    }

    sequelize.addModels([Article, User]);
    await sequelize.sync({ force: true });

    return { Article, User };
  });

  describe('setAssociations', () => {
    it('associates target models to the source model', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      expect(await article.getAuthors()).to.be.empty;
      expect(article.id).to.be.a('number');
      expect(user.id).to.be.a('number');

      await article.setAuthors([user]);

      expect(await article.getAuthors()).to.have.length(1);
    });

    it('supports any iterable', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      expect(await article.getAuthors()).to.be.empty;

      await article.setAuthors(new Set([user]));

      expect(await article.getAuthors()).to.have.length(1);
    });

    it('unlinks the previous associations', async () => {
      const { User, Article } = vars;

      const [article, user1, user2] = await Promise.all([
        Article.create(),
        User.create(),
        User.create(),
      ]);

      expect(await article.getAuthors()).to.be.empty;

      await article.setAuthors([user1]);

      expect(await article.getAuthors()).to.have.length(1);

      await article.setAuthors([user2]);

      expect(await article.getAuthors()).to.have.length(1);
      expect(await article.hasAuthors([user2])).to.be.true;
    });

    it('clears associations when the parameter is null', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      await article.setAuthors([user]);

      expect(await article.getAuthors()).to.have.length(1);

      await article.setAuthors(null);

      expect(await article.getAuthors()).to.be.empty;
    });

    it('supports passing the primary key instead of an object', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      expect(await article.getAuthors()).to.be.empty;

      await article.setAuthors([user.id]);

      expect(await article.getAuthors()).to.have.length(1);
    });
  });

  describe('addAssociations', () => {
    it('associates target models to the source model', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      expect(await article.getAuthors()).to.be.empty;

      await article.addAuthors([user]);

      expect(await article.getAuthors()).to.have.length(1);
    });

    it('supports any iterable', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      expect(await article.getAuthors()).to.be.empty;

      await article.addAuthors(new Set([user]));

      expect(await article.getAuthors()).to.have.length(1);
    });

    it('supports passing the primary key instead of an object', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      expect(await article.getAuthors()).to.be.empty;

      await article.addAuthors([user.id]);

      expect(await article.getAuthors()).to.have.length(1);
    });
  });

  describe('removeAssociations', () => {
    it('unlinks the target models from the source model', async () => {
      const { User, Article } = vars;

      const [article, user1, user2] = await Promise.all([
        Article.create(),
        User.create(),
        User.create(),
      ]);

      await article.setAuthors([user1, user2]);

      expect(await article.getAuthors()).to.have.length(2);

      await article.removeAuthors([user1]);

      expect(await article.getAuthors()).to.have.length(1);
      expect(await article.hasAuthors([user1])).to.be.false;
    });

    it('supports any iterable', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      await article.setAuthors([user]);
      await article.removeAuthors(new Set([user]));

      expect(await article.getAuthors()).to.have.length(0);
    });

    it('supports passing the primary key instead of an object', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      await article.setAuthors([user]);
      await article.removeAuthors([user.id]);

      expect(await article.getAuthors()).to.have.length(0);
    });
  });

  describe('hasAssociations', () => {
    it('returns true if the target model is associated to the source model', async () => {
      const { User, Article } = vars;

      const [article, user1, user2] = await Promise.all([
        Article.create(),
        User.create(),
        User.create(),
      ]);

      await article.setAuthors([user1]);

      expect(await article.hasAuthors([user1])).to.be.true;
      expect(await article.hasAuthors([user2])).to.be.false;
      expect(await article.hasAuthors([user1, user2])).to.be.false;
    });

    it('supports any iterable', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      await article.setAuthors([user]);

      expect(await article.hasAuthors(new Set([user]))).to.be.true;
    });

    it('supports passing the primary key instead of an object', async () => {
      const { User, Article } = vars;

      const [article, user] = await Promise.all([Article.create(), User.create()]);

      await article.setAuthors([user]);

      expect(await article.hasAuthors([user.id])).to.be.true;
    });

    for (const [type, convert] of Object.entries({ string: String, bigint: BigInt })) {
      it(`supports passing the primary key of an INTEGER column as a ${type}`, async () => {
        const { User, Article } = vars;

        const [article, user1, user2] = await Promise.all([
          Article.create(),
          User.create(),
          User.create(),
        ]);

        await article.setAuthors([user1]);

        const key1: any = convert(user1.id);
        const key2: any = convert(user2.id);
        expect(await article.hasAuthors([key1])).to.be.true;
        expect(await article.hasAuthors([user1, key1])).to.be.true;
        expect(await article.hasAuthors([key2])).to.be.false;
        expect(await article.hasAuthors([user1, key2])).to.be.false;
      });
    }
  });
});

if (sequelize.dialect.supports.dataTypes.BIGINT) {
  describe('belongsToMany Mixins with BIGINT primary keys', () => {
    setResetMode('destroy');

    const vars = beforeAll2(async () => {
      class Article extends Model<InferAttributes<Article>, InferCreationAttributes<Article>> {
        declare id: CreationOptional<number>;

        @BelongsToMany(() => Tag, { through: 'ArticleTag' })
        declare tags?: Tag[];

        declare setTags: BelongsToManySetAssociationsMixin<Tag, Tag['id']>;
        declare hasTags: BelongsToManyHasAssociationsMixin<Tag, Tag['id']>;
      }

      class Tag extends Model<InferAttributes<Tag>, InferCreationAttributes<Tag>> {
        @Attribute(DataTypes.BIGINT)
        @AutoIncrement
        @PrimaryKey
        declare id: CreationOptional<number | string | bigint>;
      }

      sequelize.addModels([Article, Tag]);
      await sequelize.sync({ force: true });

      return { Article, Tag };
    });

    for (const [type, convert] of Object.entries({
      string: String,
      number: Number,
      bigint: BigInt,
    })) {
      it(`supports passing the primary key of a BIGINT column as a ${type}`, async () => {
        const { Article, Tag } = vars;

        const [article, tag1, tag2] = await Promise.all([
          Article.create(),
          Tag.create(),
          Tag.create(),
        ]);

        await article.setTags([tag1]);

        expect(await article.hasTags([convert(tag1.id)])).to.be.true;
        expect(await article.hasTags([convert(tag2.id)])).to.be.false;
      });
    }

    it('supports instances that have a BIGINT primary key', async () => {
      const { Article, Tag } = vars;

      const [article, { id }] = await Promise.all([Article.create(), Tag.create()]);
      const tag = await Tag.findByPk(id, { rejectOnEmpty: true });

      await article.setTags([tag]);

      expect(await article.hasTags([tag])).to.be.true;
    });
  });
}
