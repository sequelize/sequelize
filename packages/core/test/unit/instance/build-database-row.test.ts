import type { IncludeOptions, Model as ModelInstance, ModelStatic } from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { beforeAll2, sequelize } from '../../support.js';

interface DatabaseRowOptions {
  attributes: Array<string | [string, string]>;
  include?: IncludeOptions[];
}

// Uses the options that the query classes use for the rows of a SELECT query.
function buildDatabaseRow(
  model: ModelStatic<ModelInstance>,
  row: Record<string, unknown>,
  options: DatabaseRowOptions,
): any {
  const buildOptions = { isNewRecord: false, raw: true, comesFromDatabase: true, ...options };

  return model.build(row, buildOptions);
}

describe('Model.build with a database row', () => {
  afterEach(() => {
    sinon.restore();
  });

  it('assigns the row as is, without marking anything as changed', () => {
    const User = sequelize.define('User', { name: DataTypes.STRING, age: DataTypes.INTEGER });
    const user = buildDatabaseRow(
      User,
      { id: 1, name: null, age: '42' },
      { attributes: ['id', 'name', 'age'] },
    );

    expect(user.dataValues).to.deep.equal({ id: 1, name: null, age: '42' });
    expect(user._previousDataValues).to.deep.equal(user.dataValues);
    expect(user._previousDataValues).not.to.equal(user.dataValues);
    expect(user.changed()).to.equal(false);
    expect(user.isNewRecord).to.equal(false);
  });

  it('sanitizes raw values that do not come from the database', () => {
    const User = sequelize.define('User', { age: DataTypes.INTEGER });
    const options = { raw: true, attributes: ['age'] };
    const user = User.build({ age: '42' }, options);

    expect(user.get('age')).to.equal(42);
  });

  it('does not run custom getters and setters on load', () => {
    const getter = sinon.spy();
    const setter = sinon.spy();
    const User = sequelize.define('User', {
      name: {
        type: DataTypes.STRING,
        get() {
          getter();

          return `get ${this.getDataValue('name')}`;
        },
        set(value) {
          setter(value);
          this.setDataValue('name', `set ${value}`);
        },
      },
    });

    const user = buildDatabaseRow(User, { id: 1, name: 'Zoe' }, { attributes: ['id', 'name'] });

    expect(getter).not.to.have.been.called;
    expect(setter).not.to.have.been.called;
    expect(user.dataValues.name).to.equal('Zoe');

    expect(user.name).to.equal('get Zoe');
    expect(getter).to.have.been.calledOnce;

    user.name = 'Ada';
    expect(setter).to.have.been.calledOnceWithExactly('Ada');
    expect(user.dataValues.name).to.equal('set Ada');
  });

  describe('virtual attributes', () => {
    const vars = beforeAll2(() => {
      const User = sequelize.define('User', {
        name: DataTypes.STRING,
        label: {
          type: DataTypes.VIRTUAL(DataTypes.STRING, ['name']),
          get() {
            return this.getDataValue('label') ?? `label of ${this.getDataValue('name')}`;
          },
        },
      });

      return { User };
    });

    it('computes a selected virtual attribute that is not in the row', () => {
      const user = buildDatabaseRow(
        vars.User,
        { id: 1, name: 'Zoe' },
        { attributes: ['id', 'label', 'name'] },
      );

      expect(user.dataValues).to.deep.equal({ id: 1, name: 'Zoe' });
      expect(user.label).to.equal('label of Zoe');
    });

    it('keeps the value of a selected virtual attribute that is in the row', () => {
      const user = buildDatabaseRow(
        vars.User,
        { id: 1, label: 'from the query' },
        { attributes: ['id', ['LOWER(name)', 'label']] },
      );

      expect(user.dataValues).to.deep.equal({ id: 1, label: 'from the query' });
      expect(user.label).to.equal('from the query');
    });

    it('keeps the value of a virtual attribute that is not selected', () => {
      const user = buildDatabaseRow(
        vars.User,
        { id: 1, label: 'from the row' },
        { attributes: ['id'] },
      );

      expect(user.dataValues).to.deep.equal({ id: 1, label: 'from the row' });
      expect(user._previousDataValues).to.deep.equal({ id: 1, label: 'from the row' });
    });
  });

  it('supports aliased, missing and undeclared attributes', () => {
    const User = sequelize.define('User', { name: DataTypes.STRING, age: DataTypes.INTEGER });
    const user = buildDatabaseRow(
      User,
      { id: 1, alias: 'Zoe', undeclared: 5, notSelected: 6, age: undefined },
      { attributes: ['id', ['name', 'alias'], 'undeclared', 'age', 'name'] },
    );

    expect(user.dataValues).to.deep.equal({ id: 1, alias: 'Zoe', undeclared: 5 });
    expect(Object.keys(user.dataValues)).to.deep.equal(['id', 'alias', 'undeclared']);
    expect(user.get('alias')).to.equal('Zoe');
    expect(user.get('undeclared')).to.equal(5);
    expect(user.get('name')).to.equal(undefined);
  });

  describe('includes', () => {
    const vars = beforeAll2(() => {
      const setter = sinon.spy();
      const User = sequelize.define('User', { name: DataTypes.STRING });
      const Post = sequelize.define('Post', {
        title: {
          type: DataTypes.STRING,
          set(value) {
            setter(value);
            this.setDataValue('title', `set ${value}`);
          },
        },
      });
      const Comment = sequelize.define('Comment', { text: DataTypes.STRING });

      User.hasOne(Post, { as: 'pinnedPost', foreignKey: 'pinnedById', inverse: 'pinnedBy' });
      User.hasMany(Post, { as: 'posts', foreignKey: 'authorId', inverse: 'author' });
      Post.hasMany(Comment, { as: 'comments', foreignKey: 'postId' });

      return { setter, User, Post, Comment };
    });

    it('builds single, multiple and nested includes', () => {
      const user = buildDatabaseRow(
        vars.User,
        {
          id: 1,
          name: 'Zoe',
          pinnedPost: { id: 10, title: 'a' },
          posts: [
            { id: 10, title: 'a', comments: [{ id: 100, text: 'x' }] },
            { id: 11, title: 'b', comments: [] },
          ],
        },
        {
          attributes: ['id', 'name'],
          include: [
            { association: 'pinnedPost', attributes: ['id', 'title'] },
            {
              association: 'posts',
              attributes: ['id', 'title'],
              include: [{ association: 'comments', attributes: ['id', 'text'] }],
            },
          ],
        },
      );

      expect(Object.keys(user.dataValues)).to.deep.equal(['id', 'name', 'pinnedPost', 'posts']);
      expect(user.pinnedPost).to.be.instanceof(vars.Post);
      expect(user.pinnedPost).to.equal(user.dataValues.pinnedPost);
      expect(user.posts).to.equal(user.dataValues.posts);
      expect(user.posts).to.have.length(2);
      expect(user.posts[0]).to.be.instanceof(vars.Post);
      expect(user.posts[0].comments[0]).to.be.instanceof(vars.Comment);
      expect(user.posts[1].comments).to.deep.equal([]);
      expect(user.get({ plain: true })).to.deep.equal({
        id: 1,
        name: 'Zoe',
        pinnedPost: { id: 10, title: 'a' },
        posts: [
          { id: 10, title: 'a', comments: [{ id: 100, text: 'x' }] },
          { id: 11, title: 'b', comments: [] },
        ],
      });

      for (const instance of [user, user.pinnedPost, ...user.posts, user.posts[0].comments[0]]) {
        expect(instance.changed()).to.equal(false);
        expect(instance.isNewRecord).to.equal(false);
        expect(instance._previousDataValues).to.deep.equal(instance.dataValues);
      }
    });

    it('does not run the setters of an included model on load', () => {
      vars.setter.resetHistory();

      const user = buildDatabaseRow(
        vars.User,
        { id: 1, pinnedPost: { id: 10, title: 'a' } },
        {
          attributes: ['id'],
          include: [{ association: 'pinnedPost', attributes: ['id', 'title'] }],
        },
      );

      expect(vars.setter).not.to.have.been.called;
      expect(user.pinnedPost.title).to.equal('a');

      user.pinnedPost.title = 'b';
      expect(vars.setter).to.have.been.calledOnceWithExactly('b');
      expect(user.pinnedPost.title).to.equal('set b');
    });

    it('builds empty includes', () => {
      const user = buildDatabaseRow(
        vars.User,
        {
          id: 1,
          pinnedPost: { id: null, title: null },
          posts: [{ id: null, title: null }],
        },
        {
          attributes: ['id'],
          include: [
            { association: 'pinnedPost', attributes: ['id', 'title'] },
            { association: 'posts', attributes: ['id', 'title'] },
          ],
        },
      );

      expect(user.dataValues).to.deep.equal({ id: 1, pinnedPost: null, posts: [] });
      expect(user.pinnedPost).to.equal(null);
      expect(user.posts).to.deep.equal([]);

      const userWithNull = buildDatabaseRow(
        vars.User,
        { id: 1, pinnedPost: null },
        {
          attributes: ['id'],
          include: [{ association: 'pinnedPost', attributes: ['id', 'title'] }],
        },
      );

      expect(userWithNull.pinnedPost).to.equal(null);
    });

    it('builds an include whose name is also in the attributes', () => {
      const user = buildDatabaseRow(
        vars.User,
        { id: 1, pinnedPost: { id: 10, title: 'a' } },
        {
          attributes: ['id', 'pinnedPost'],
          include: [{ association: 'pinnedPost', attributes: ['id', 'title'] }],
        },
      );

      expect(user.pinnedPost).to.be.instanceof(vars.Post);
      expect(user.dataValues.pinnedPost).to.equal(user.pinnedPost);
    });
  });

  it('calls an overridden set method for every attribute', () => {
    const keys: unknown[] = [];

    class User extends Model {
      declare dataValues: Record<string, unknown>;

      set(key: any, value?: any, options?: any): this {
        if (typeof key === 'string') {
          keys.push(key);
        }

        return super.set(key, key === 'name' ? `override ${value}` : value, options);
      }
    }

    User.init({ name: DataTypes.STRING }, { sequelize });

    const user = buildDatabaseRow(User, { id: 1, name: 'Zoe' }, { attributes: ['id', 'name'] });

    expect(keys).to.deep.equal(['id', 'name']);
    expect(user.dataValues).to.deep.equal({ id: 1, name: 'override Zoe' });
    expect(user.changed()).to.equal(false);
  });

  it('tracks the changes that are made after the load and only saves those', async () => {
    const User = sequelize.define(
      'User',
      { name: DataTypes.STRING, age: DataTypes.INTEGER },
      { timestamps: false },
    );
    const user = buildDatabaseRow(
      User,
      { id: 1, name: 'Zoe', age: 42 },
      { attributes: ['id', 'name', 'age'] },
    );
    const savedValues: unknown[] = [];
    const updateStub = sinon
      .stub(sequelize.queryInterface, 'update')
      .callsFake(async (instance, _tableName, values) => {
        // save() adds the other attributes to this object afterwards
        savedValues.push({ ...values });

        return [instance, 1] as any;
      });

    user.name = 'Zoe';
    expect(user.changed()).to.equal(false);
    await user.save();
    expect(updateStub).not.to.have.been.called;

    user.name = 'Ada';
    expect(user.changed()).to.deep.equal(['name']);
    expect(user.previous('name')).to.equal('Zoe');
    expect(user.previous()).to.deep.equal({ name: 'Zoe' });

    await user.save();
    expect(updateStub).to.have.been.calledOnce;
    expect(savedValues).to.deep.equal([{ name: 'Ada' }]);
    expect(updateStub.firstCall.args[3]).to.deep.equal({ id: 1 });
    expect(user.changed()).to.equal(false);
  });
});
