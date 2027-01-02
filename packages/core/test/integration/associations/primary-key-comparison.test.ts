import type {
  BelongsToManyAddAssociationsMixin,
  BelongsToManyGetAssociationsMixin,
  BelongsToManyHasAssociationMixin,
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
import { beforeAll2, sequelize, setResetMode } from '../support.js';

const dialectName = sequelize.dialect.name;

describe('associations between models with a binary primary key', () => {
  // binary keys do not work reliably in db2, see "hasAssociations with binary key" in belongs-to-many.test.js
  // Snowflake does not map BLOB to BINARY or support BLOB literals yet.
  if (['db2', 'snowflake'].includes(dialectName)) {
    return;
  }

  setResetMode('destroy');

  const binaryKeyType = ['mysql', 'mariadb'].includes(dialectName)
    ? 'BINARY(16)'
    : ['oracle', 'ibmi'].includes(dialectName)
      ? DataTypes.STRING(16, true)
      : DataTypes.BLOB('tiny');

  const articleId = Buffer.alloc(16, 1);
  const targetId = Buffer.alloc(16, 2);

  const vars = beforeAll2(async () => {
    class Article extends Model<InferAttributes<Article>, InferCreationAttributes<Article>> {
      @Attribute({ type: binaryKeyType })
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
      @Attribute({ type: binaryKeyType })
      @PrimaryKey
      declare id: Buffer;
    }

    class Comment extends Model<InferAttributes<Comment>, InferCreationAttributes<Comment>> {
      @Attribute({ type: binaryKeyType })
      @PrimaryKey
      declare id: Buffer;

      @Attribute({ type: binaryKeyType })
      @NotNull
      declare articleId: Buffer;
    }

    class Summary extends Model<InferAttributes<Summary>, InferCreationAttributes<Summary>> {
      @Attribute({ type: binaryKeyType })
      @PrimaryKey
      declare id: Buffer;

      @Attribute({ type: binaryKeyType })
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

    if (binaryKeyType instanceof DataTypes.BLOB) {
      it('does not destroy the target when setting the same primary key as a Uint8Array', async () => {
        const { Article, Summary } = vars;
        const article = await Article.create({ id: articleId });
        await Summary.create({ id: targetId, articleId });

        // @ts-expect-error -- the attribute is typed as Buffer, but BLOB accepts any Uint8Array
        await article.setSummary(new Uint8Array(targetId));

        expect(await Summary.count()).to.equal(1);
      });
    }

    it('does not destroy the target when setting the same instance again', async () => {
      const { Article, Summary } = vars;
      const article = await Article.create({ id: articleId });
      const summary = await Summary.create({ id: targetId, articleId });

      await article.setSummary(summary);

      expect(await Summary.count()).to.equal(1);
    });
  });
});

describe('hasOne with a custom primary key setter', () => {
  setResetMode('destroy');

  it('does not apply the setter twice when given the stored key', async () => {
    const Article = sequelize.define('Article', {});
    const Summary = sequelize.define('Summary', {
      id: {
        type: DataTypes.STRING(64),
        primaryKey: true,
        set(value: string) {
          this.setDataValue('id', `prefix:${value}`);
        },
      },
    });
    const association = Article.hasOne(Summary, {
      foreignKey: { name: 'articleId', allowNull: false },
    });
    await sequelize.sync({ force: true });
    const article = await Article.create({});
    const summary = await Summary.create({ id: 'x', articleId: article.get('id') });

    await association.set(article, summary.get('id'));

    await summary.reload();
    expect(summary.get('articleId')).to.equal(article.get('id'));
  });
});

describe('associations between models whose primary key is 0', () => {
  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    class Article extends Model<InferAttributes<Article>, InferCreationAttributes<Article>> {
      @Attribute(DataTypes.INTEGER)
      @PrimaryKey
      declare id: number;

      @BelongsToMany(() => Tag, { through: 'ArticleTag' })
      declare tags?: Tag[];

      declare setTags: BelongsToManySetAssociationsMixin<Tag, Tag['id']>;
      declare hasTag: BelongsToManyHasAssociationMixin<Tag, Tag['id']>;

      @HasMany(() => Comment, 'articleId')
      declare comments?: Comment[];

      declare setComments: HasManySetAssociationsMixin<Comment, Comment['id']>;

      @HasOne(() => Summary, 'articleId')
      declare summary?: Summary;

      declare setSummary: HasOneSetAssociationMixin<Summary, Summary['id']>;
    }

    class Comment extends Model<InferAttributes<Comment>, InferCreationAttributes<Comment>> {
      @Attribute(DataTypes.INTEGER)
      @PrimaryKey
      declare id: number;

      @Attribute(DataTypes.INTEGER)
      @NotNull
      declare articleId: number;
    }

    class Summary extends Model<InferAttributes<Summary>, InferCreationAttributes<Summary>> {
      @Attribute(DataTypes.INTEGER)
      @PrimaryKey
      declare id: number;

      @Attribute(DataTypes.INTEGER)
      @NotNull
      declare articleId: number;
    }

    class Tag extends Model<InferAttributes<Tag>, InferCreationAttributes<Tag>> {
      @Attribute(DataTypes.INTEGER)
      @PrimaryKey
      declare id: number;
    }

    sequelize.addModels([Article, Comment, Summary, Tag]);
    await sequelize.sync({ force: true });

    return { Article, Comment, Summary, Tag };
  });

  it('recognizes a belongsToMany target with key 0 when checking for -0', async () => {
    const { Article, Tag } = vars;
    const article = await Article.create({ id: 1 });
    const tag = await Tag.create({ id: 0 });
    await article.setTags([tag]);

    expect(await article.hasTag(-0)).to.be.true;
  });

  it('does not destroy hasMany targets when setting -0', async () => {
    const { Article, Comment } = vars;
    const article = await Article.create({ id: 1 });
    await Comment.create({ id: 0, articleId: 1 });

    await article.setComments([-0]);

    expect(await Comment.count()).to.equal(1);
  });

  it('does not destroy the hasOne target when setting the same primary key again', async () => {
    const { Article, Summary } = vars;
    const article = await Article.create({ id: 1 });
    await Summary.create({ id: 0, articleId: 1 });

    await article.setSummary(0);

    expect(await Summary.count()).to.equal(1);
  });

  it('associates a hasOne target by its primary key', async () => {
    const { Article, Summary } = vars;
    await Article.bulkCreate([{ id: 1 }, { id: 2 }]);
    const summary = await Summary.create({ id: 0, articleId: 1 });
    const article2 = await Article.findByPk(2, { rejectOnEmpty: true });

    await article2.setSummary(0);
    await summary.reload();

    expect(summary.articleId).to.equal(2);
  });
});
