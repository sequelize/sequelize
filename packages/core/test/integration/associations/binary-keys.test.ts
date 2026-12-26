import type {
  BelongsToManyAddAssociationsMixin,
  BelongsToManyGetAssociationsMixin,
  BelongsToManySetAssociationsMixin,
  HasManySetAssociationsMixin,
  HasOneSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import {
  Attribute,
  BelongsToMany,
  HasMany,
  HasOne,
  NotNull,
  PrimaryKey,
} from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support';

const dialectName = sequelize.dialect.name;

describe('associations between models with a binary primary key', () => {
  // binary keys do not work reliably in db2, see "hasAssociations with binary key" in belongs-to-many.test.js
  if (dialectName === 'db2') {
    return;
  }

  setResetMode('destroy');

  const binaryKeyType = ['mysql', 'mariadb', 'ibmi'].includes(dialectName)
    ? 'BINARY(16)'
    : dialectName === 'oracle'
      ? DataTypes.STRING(16, true)
      : DataTypes.BLOB('tiny');

  const articleId = Buffer.alloc(16, 1);
  const targetId = Buffer.alloc(16, 2);

  const vars = beforeAll2(async () => {
    class Article extends Model<InferAttributes<Article>, InferCreationAttributes<Article>> {
      @Attribute(binaryKeyType)
      @PrimaryKey
      declare id: Buffer;

      @BelongsToMany(() => Tag, { through: 'ArticleTag' })
      declare tags?: Tag[];

      declare getTags: BelongsToManyGetAssociationsMixin<Tag>;
      declare setTags: BelongsToManySetAssociationsMixin<Tag, Tag['id']>;
      declare addTags: BelongsToManyAddAssociationsMixin<Tag, Tag['id']>;

      @HasMany(() => Comment, 'articleId')
      declare comments?: Comment[];

      declare setComments: HasManySetAssociationsMixin<Comment, Comment['id']>;

      @HasOne(() => Summary, 'articleId')
      declare summary?: Summary;

      declare setSummary: HasOneSetAssociationMixin<Summary, Summary['id']>;
    }

    class Tag extends Model<InferAttributes<Tag>, InferCreationAttributes<Tag>> {
      @Attribute(binaryKeyType)
      @PrimaryKey
      declare id: Buffer;
    }

    class Comment extends Model<InferAttributes<Comment>, InferCreationAttributes<Comment>> {
      @Attribute(binaryKeyType)
      @PrimaryKey
      declare id: Buffer;

      @Attribute(binaryKeyType)
      @NotNull
      declare articleId: Buffer;
    }

    class Summary extends Model<InferAttributes<Summary>, InferCreationAttributes<Summary>> {
      @Attribute(binaryKeyType)
      @PrimaryKey
      declare id: Buffer;

      @Attribute(binaryKeyType)
      @NotNull
      declare articleId: Buffer;
    }

    sequelize.addModels([Article, Tag, Comment, Summary]);
    await sequelize.sync({ force: true });

    return { Article, Tag, Comment, Summary };
  });

  describe('belongsToMany', () => {
    it('does not add a target that is already associated a second time', async () => {
      const { Article, Tag } = vars;
      const article = await Article.create({ id: articleId });
      const tag = await Tag.create({ id: targetId });

      await article.addTags([tag]);
      await article.addTags([Buffer.from(targetId)]);

      expect(await article.getTags()).to.have.length(1);
    });

    it('keeps the through row of targets that remain associated', async () => {
      const { Article, Tag } = vars;
      const article = await Article.create({ id: articleId });
      const tag = await Tag.create({ id: targetId });
      await article.addTags([tag]);

      const queries: string[] = [];
      await article.setTags([Buffer.from(targetId)], { logging: sql => queries.push(sql) });

      expect(queries).to.have.length(1);
      expect(await article.getTags()).to.have.length(1);
    });
  });

  describe('hasMany', () => {
    it('does not destroy targets that remain associated', async () => {
      const { Article, Comment } = vars;
      const article = await Article.create({ id: articleId });
      await Comment.create({ id: targetId, articleId });

      await article.setComments([Buffer.from(targetId)]);

      expect(await Comment.count()).to.equal(1);
    });
  });

  describe('hasOne', () => {
    it('does not destroy the target when setting the same primary key again', async () => {
      const { Article, Summary } = vars;
      const article = await Article.create({ id: articleId });
      await Summary.create({ id: targetId, articleId });

      await article.setSummary(Buffer.from(targetId));

      expect(await Summary.count()).to.equal(1);
    });

    it('does not destroy the target when setting the same instance again', async () => {
      const { Article, Summary } = vars;
      const article = await Article.create({ id: articleId });
      const summary = await Summary.create({ id: targetId, articleId });

      await article.setSummary(summary);

      expect(await Summary.count()).to.equal(1);
    });
  });
});
