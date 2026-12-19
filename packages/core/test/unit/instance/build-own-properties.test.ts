import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { expect } from 'chai';
import { sequelize } from '../../support';

// `attributes` is an internal build option (the select query passes it) and `_options` internal instance
// state, so neither is part of the public types.
function attributesOption(attributes: unknown[]): any {
  return { attributes, raw: true, isNewRecord: false };
}

function storedAttributes(instance: Model): string[] {
  return (instance as unknown as { _options: { attributes: string[] } })._options.attributes;
}

describe('Model.build own properties and attributes', () => {
  describe('class fields that shadow attributes', () => {
    class Article extends Model<InferAttributes<Article>, InferCreationAttributes<Article>> {
      // A real class field (not `declare`) defines an own property that hides the attribute accessor.
      title: CreationOptional<string> = 'class field default';
      // A class field that is not an attribute must be kept.
      notAnAttribute: NonAttribute<string> = 'kept';
      declare id: number;
    }

    before(() => {
      Article.init(
        { id: { type: DataTypes.INTEGER, primaryKey: true }, title: DataTypes.STRING },
        { sequelize, timestamps: false },
      );
    });

    it('removes own properties named like attributes, so the accessors work', () => {
      const article = Article.build({ id: 1, title: 'from values' });

      expect(Object.hasOwn(article, 'title')).to.equal(false);
      expect(article.title).to.equal('from values');
      expect(article.get('title')).to.equal('from values');

      article.title = 'changed';
      expect(article.getDataValue('title')).to.equal('changed');
      expect(article.changed('title')).to.equal(true);
    });

    it('keeps own properties that are not attributes', () => {
      const article = Article.build({ id: 1 });

      expect(Object.hasOwn(article, 'notAnAttribute')).to.equal(true);
      expect(article.notAnAttribute).to.equal('kept');
    });

    it('does the same for every instance of a bulkBuild', () => {
      const articles = Article.bulkBuild([
        { id: 1, title: 'a' },
        { id: 2, title: 'b' },
      ]);

      expect(articles.map(article => Object.hasOwn(article, 'title'))).to.deep.equal([
        false,
        false,
      ]);
      expect(articles.map(article => article.title)).to.deep.equal(['a', 'b']);
    });
  });

  describe('attributes option', () => {
    it('normalizes [column, alias] pairs to the alias', () => {
      const User = sequelize.define(
        'BuildAttributesUser',
        { name: DataTypes.STRING },
        { timestamps: false },
      );

      const user = User.build({ name: 'Ada' }, attributesOption([['name', 'name'], 'id']));

      expect(storedAttributes(user)).to.deep.equal(['name', 'id']);
    });

    it('keeps its own copy of the attributes array passed to build', () => {
      const User = sequelize.define(
        'BuildAttributesUser2',
        { name: DataTypes.STRING },
        { timestamps: false },
      );
      const attributes = ['id', 'name'];

      const user = User.build({ name: 'Ada' }, attributesOption(attributes));
      attributes.length = 0;

      expect(storedAttributes(user)).not.to.equal(attributes);
      expect(storedAttributes(user)).to.deep.equal(['id', 'name']);
      expect(user.get('name')).to.equal('Ada');
    });

    it('normalizes the attributes of every instance of a bulkBuild', () => {
      const User = sequelize.define(
        'BuildAttributesUser3',
        { name: DataTypes.STRING },
        { timestamps: false },
      );

      const users = User.bulkBuild(
        [{ name: 'a' }, { name: 'b' }],
        attributesOption([['name', 'name'], 'id']),
      );

      expect(users.map(user => storedAttributes(user))).to.deep.equal([
        ['name', 'id'],
        ['name', 'id'],
      ]);
      expect(users.map(user => user.get('name'))).to.deep.equal(['a', 'b']);
    });
  });
});
