import { DataTypes, literal, Op } from '@sequelize/core';
import { expect } from 'chai';
import * as Support from '../support.js';

describe(Support.getTestDialectTeaser('Include'), () => {
  describe('LIMIT', () => {
    /*
     * shortcut for building simple {name: 'foo'} seed data
     */
    function build(...args: any[]) {
      return args.map(arg => ({ name: arg }));
    }

    /*
     * association overview
     * [Task]N---N[Project]N---N[User]N---N[Hobby]
     *                            1
     *                            |
     *                            |
     *                            |
     *                            N
     *            [Comment]N---1[Post]N---N[Tag]N---1[Color]
     *                            1
     *                            |
     *                            |
     *                            |
     *                            N
     *                        [Footnote]
     */
    beforeEach(function () {
      this.Project = this.sequelize.define(
        'Project',
        {
          name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      this.User = this.sequelize.define(
        'User',
        {
          name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      this.Task = this.sequelize.define(
        'Task',
        {
          name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      this.Hobby = this.sequelize.define(
        'Hobby',
        {
          name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      this.User.belongsToMany(this.Project, { through: 'user_project' });
      this.Project.belongsToMany(this.User, { through: 'user_project' });

      this.Project.belongsToMany(this.Task, { through: 'task_project' });
      this.Task.belongsToMany(this.Project, { through: 'task_project' });

      this.User.belongsToMany(this.Hobby, { through: 'user_hobby' });
      this.Hobby.belongsToMany(this.User, { through: 'user_hobby' });

      this.Post = this.sequelize.define(
        'Post',
        {
          name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      this.Comment = this.sequelize.define(
        'Comment',
        {
          name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
          status: DataTypes.STRING,
        },
        { timestamps: false },
      );

      this.Tag = this.sequelize.define(
        'Tag',
        {
          name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      this.Color = this.sequelize.define(
        'Color',
        {
          name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      this.Footnote = this.sequelize.define(
        'Footnote',
        {
          name: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      this.Post.hasMany(this.Comment);
      this.Comment.belongsTo(this.Post);

      this.Post.belongsToMany(this.Tag, { through: 'post_tag' });
      this.Tag.belongsToMany(this.Post, { through: 'post_tag' });

      this.Post.hasMany(this.Footnote);
      this.Footnote.belongsTo(this.Post);

      this.User.hasMany(this.Post);
      this.Post.belongsTo(this.User);

      this.Tag.belongsTo(this.Color);
      this.Color.hasMany(this.Tag);
    });

    /*
     * many-to-many
     */
    it('supports many-to-many association with where clause', async function () {
      await this.sequelize.sync({ force: true });

      const [projects, users] = await Promise.all([
        this.Project.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.User.bulkCreate(build('Alice', 'Bob')),
      ]);

      await Promise.all([
        projects[0].addUser(users[0]),
        projects[1].addUser(users[1]),
        projects[2].addUser(users[0]),
      ]);

      const result = await this.Project.findAll({
        include: [
          {
            model: this.User,
            where: {
              name: 'Alice',
            },
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('charlie');
    });

    it('supports 2 levels of required many-to-many associations', async function () {
      await this.sequelize.sync({ force: true });

      const [projects, users, hobbies] = await Promise.all([
        this.Project.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.User.bulkCreate(build('Alice', 'Bob')),
        this.Hobby.bulkCreate(build('archery', 'badminton')),
      ]);

      await Promise.all([
        projects[0].addUser(users[0]),
        projects[1].addUser(users[1]),
        projects[2].addUser(users[0]),
        users[0].addHobby(hobbies[0]),
      ]);

      const result = await this.Project.findAll({
        include: [
          {
            model: this.User,
            required: true,
            include: [
              {
                model: this.Hobby,
                required: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('charlie');
    });

    it('supports 2 levels of required many-to-many associations with where clause', async function () {
      await this.sequelize.sync({ force: true });

      const [projects, users, hobbies] = await Promise.all([
        this.Project.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.User.bulkCreate(build('Alice', 'Bob')),
        this.Hobby.bulkCreate(build('archery', 'badminton')),
      ]);

      await Promise.all([
        projects[0].addUser(users[0]),
        projects[1].addUser(users[1]),
        projects[2].addUser(users[0]),
        users[0].addHobby(hobbies[0]),
        users[1].addHobby(hobbies[1]),
      ]);

      const result = await this.Project.findAll({
        include: [
          {
            model: this.User,
            required: true,
            include: [
              {
                model: this.Hobby,
                where: {
                  name: 'archery',
                },
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('charlie');
    });

    it('supports 2 levels of required many-to-many associations with through.where clause', async function () {
      await this.sequelize.sync({ force: true });

      const [projects, users, hobbies] = await Promise.all([
        this.Project.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.User.bulkCreate(build('Alice', 'Bob')),
        this.Hobby.bulkCreate(build('archery', 'badminton')),
      ]);

      await Promise.all([
        projects[0].addUser(users[0]),
        projects[1].addUser(users[1]),
        projects[2].addUser(users[0]),
        users[0].addHobby(hobbies[0]),
        users[1].addHobby(hobbies[1]),
      ]);

      const result = await this.Project.findAll({
        include: [
          {
            model: this.User,
            required: true,
            include: [
              {
                model: this.Hobby,
                required: true,
                through: {
                  where: {
                    hobbyName: 'archery',
                  },
                },
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('charlie');
    });

    it('supports 3 levels of required many-to-many associations with where clause', async function () {
      await this.sequelize.sync({ force: true });

      const [tasks, projects, users, hobbies] = await Promise.all([
        this.Task.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.Project.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.User.bulkCreate(build('Alice', 'Bob', 'Charlotte')),
        this.Hobby.bulkCreate(build('archery', 'badminton')),
      ]);

      await Promise.all([
        tasks[0].addProject(projects[0]),
        tasks[1].addProject(projects[1]),
        tasks[2].addProject(projects[2]),
        projects[0].addUser(users[0]),
        projects[1].addUser(users[1]),
        projects[2].addUser(users[0]),
        users[0].addHobby(hobbies[0]),
        users[1].addHobby(hobbies[1]),
      ]);

      const result = await this.Task.findAll({
        include: [
          {
            model: this.Project,
            required: true,
            include: [
              {
                model: this.User,
                required: true,
                include: [
                  {
                    model: this.Hobby,
                    where: {
                      name: 'archery',
                    },
                  },
                ],
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('charlie');
    });

    it('supports required many-to-many association', async function () {
      await this.sequelize.sync({ force: true });

      const [projects, users] = await Promise.all([
        this.Project.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.User.bulkCreate(build('Alice', 'Bob')),
      ]);

      await Promise.all([
        // alpha
        projects[0].addUser(users[0]), // charlie
        projects[2].addUser(users[0]),
      ]);

      const result = await this.Project.findAll({
        include: [
          {
            model: this.User,
            required: true,
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('charlie');
    });

    it('supports optional many-to-many association with nested required association', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, tags, colors] = await Promise.all([
        this.Post.bulkCreate(build('alpha', 'bravo')),
        this.Tag.bulkCreate(build('atag')),
        this.Color.bulkCreate(build('red')),
      ]);

      await Promise.all([posts[0].addTag(tags[0]), tags[0].setColor(colors[0])]);

      const result = await this.Post.findAll({
        include: [
          {
            model: this.Tag,
            required: false,
            include: [
              {
                model: this.Color,
                required: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 10,
      });

      expect(result.map((post: any) => post.name)).to.deep.equal(['alpha', 'bravo']);
    });

    it('supports optional many-to-one association with nested required association', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[1].addFootnote(footnotes[0]),
      ]);

      const result = await this.Comment.findAll({
        include: [
          {
            model: this.Post,
            required: false,
            include: [
              {
                model: this.Footnote,
                required: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 3,
      });

      expect(result.map((comment: any) => comment.name)).to.deep.equal(['a', 'b', 'c']);
    });

    it('supports optional one-to-one association with nested required association', async function () {
      const Parent = this.sequelize.define(
        'HasOneParent',
        { name: DataTypes.STRING },
        { timestamps: false },
      );
      const Child = this.sequelize.define(
        'HasOneChild',
        { name: DataTypes.STRING },
        { timestamps: false },
      );
      const Leaf = this.sequelize.define(
        'HasOneLeaf',
        { name: DataTypes.STRING },
        { timestamps: false },
      );
      Parent.hasOne(Child, { as: 'child', foreignKey: 'parentId' });
      Child.hasMany(Leaf, { as: 'leaves', foreignKey: 'childId' });

      await this.sequelize.sync({ force: true });

      const parents = await Parent.bulkCreate(build('parent 1', 'parent 2', 'parent 3'));
      const children = await Child.bulkCreate([
        { name: 'child 1', parentId: parents[0].id },
        { name: 'child 2', parentId: parents[1].id },
      ]);
      await Leaf.create({ name: 'leaf 1', childId: children[0].id });

      const result = await Parent.findAll({
        include: [
          {
            association: 'child',
            required: false,
            include: [
              {
                association: 'leaves',
                required: true,
              },
            ],
          },
        ],
        order: ['id'],
        limit: 3,
      });

      expect(result.map((parent: any) => parent.name)).to.deep.equal([
        'parent 1',
        'parent 2',
        'parent 3',
      ]);
      expect(result[1].child).to.equal(null);
      expect(result[2].child).to.equal(null);
    });

    it('supports optional one-to-one association with an unselected custom sourceKey', async function () {
      const Parent = this.sequelize.define(
        'HasOneSourceKeyParent',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          code: { type: DataTypes.STRING, unique: true },
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Child = this.sequelize.define(
        'HasOneSourceKeyChild',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          parentCode: DataTypes.STRING,
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Leaf = this.sequelize.define(
        'HasOneSourceKeyLeaf',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          childId: DataTypes.INTEGER,
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      Parent.hasOne(Child, { as: 'child', foreignKey: 'parentCode', sourceKey: 'code' });
      Child.hasMany(Leaf, { as: 'leaves', foreignKey: 'childId' });

      await this.sequelize.sync({ force: true });

      const parents = await Parent.bulkCreate([
        { name: 'parent 1', code: 'code 1' },
        { name: 'parent 2', code: 'code 2' },
        { name: 'parent 3', code: 'code 3' },
      ]);
      const children = await Child.bulkCreate([
        { name: 'child 1', parentCode: 'code 1' },
        { name: 'child 2', parentCode: 'code 2' },
      ]);
      await Leaf.create({ name: 'leaf 1', childId: children[0].id });

      const result = await Parent.findAll({
        attributes: ['name'],
        include: [
          {
            association: 'child',
            required: false,
            include: [{ association: 'leaves', required: true }],
          },
        ],
        order: ['id'],
        limit: parents.length,
      });

      expect(result.map((parent: any) => parent.name)).to.deep.equal([
        'parent 1',
        'parent 2',
        'parent 3',
      ]);
      expect(result[0].child.name).to.equal('child 1');
      expect(result[0].child.leaves.map((leaf: any) => leaf.name)).to.deep.equal(['leaf 1']);
      expect(result[1].child).to.equal(null);
      expect(result[2].child).to.equal(null);
    });

    it('supports filtering on an optional many-to-one association with a nested required association', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[1].addFootnote(footnotes[0]),
      ]);

      const result = await this.Comment.findAll({
        where: { '$post.name$': { [Op.in]: ['post 1', 'post 2'] } },
        include: [
          {
            model: this.Post,
            required: false,
            include: [
              {
                model: this.Footnote,
                required: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      expect(result.map((comment: any) => comment.name)).to.deep.equal(['c']);
    });

    it('supports an optional many-to-one association with a required nested many-to-many association', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, tags, comments] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Tag.bulkCreate(build('atag')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[1].addTag(tags[0]),
      ]);

      const result = await this.Comment.findAll({
        include: [
          {
            model: this.Post,
            required: false,
            include: [
              {
                model: this.Tag,
                required: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      expect(result.map((comment: any) => comment.name)).to.deep.equal(['a', 'b', 'c']);
      expect(result[0].post).to.equal(null);
      expect(result[1].post).to.equal(null);
      expect(result[2].post.tags.map((tag: any) => tag.name)).to.deep.equal(['atag']);
    });

    it('supports ordering by an optional included column with a limit', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[1].addFootnote(footnotes[0]),
      ]);

      const result = await this.Comment.findAll({
        include: [
          {
            model: this.Post,
            required: false,
            include: [
              {
                model: this.Footnote,
                required: true,
              },
            ],
          },
        ],
        order: [literal(this.sequelize.queryGenerator.quoteIdentifier('post.name'))],
        limit: 5,
      });

      expect(result.map((comment: any) => comment.name).sort()).to.deep.equal(['a', 'b', 'c']);
    });

    it('orders an optional included column consistently when limiting to one row', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('a', 'b')),
        this.Comment.bulkCreate(build('c1', 'c2')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[0]),
        posts[1].addComment(comments[1]),
        posts[1].addFootnote(footnotes[0]),
      ]);

      const include = [
        {
          model: this.Post,
          required: false,
          include: [
            {
              model: this.Footnote,
              required: true,
            },
          ],
        },
      ];

      const orderings = [
        [
          ['post', 'name', 'ASC'],
          ['name', 'ASC'],
        ],
        [
          ['post', 'name', 'DESC'],
          ['name', 'ASC'],
        ],
      ];

      const results = await Promise.all(
        orderings.map(async order => {
          const options = { include, order, limit: 1 };
          const limited = await this.Comment.findAll(options);
          const withoutSubQuery = await this.Comment.findAll({
            ...options,
            subQuery: false,
          });

          return {
            limited: limited.map((comment: any) => comment.name),
            withoutSubQuery: withoutSubQuery.map((comment: any) => comment.name),
          };
        }),
      );

      for (const result of results) {
        expect(result.limited).to.have.length(1);
        expect(result.limited).to.deep.equal(result.withoutSubQuery);
      }
    });

    it('supports on and where on an optional include that reference an unselected root column', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[1].addFootnote(footnotes[0]),
        comments[2].update({ status: 'published' }),
      ]);

      const results = await Promise.all(
        [
          { where: { '$Comment.status$': 'published' } },
          { on: { '$Comment.status$': 'published' } },
        ].map(includeExtra =>
          this.Comment.findAll({
            attributes: ['name'],
            include: [
              {
                model: this.Post,
                required: false,
                include: [
                  {
                    model: this.Footnote,
                    required: true,
                  },
                ],
                ...includeExtra,
              },
            ],
            order: ['name'],
            limit: 5,
          }),
        ),
      );

      for (const result of results) {
        expect(result.map((comment: any) => comment.name)).to.deep.equal(['a', 'b', 'c']);
        expect(result[0].post).to.equal(null);
        expect(result[1].post).to.equal(null);
        expect(result[2].post.name).to.equal('post 2');
      }
    });

    it('supports a required nested include below a required include within an optional include', async function () {
      const DeepComment = this.sequelize.define(
        'DeepIncludeComment',
        { name: DataTypes.STRING },
        { timestamps: false },
      );
      const DeepPost = this.sequelize.define(
        'DeepIncludePost',
        { name: DataTypes.STRING },
        { timestamps: false },
      );
      const DeepAuthor = this.sequelize.define(
        'DeepIncludeAuthor',
        { name: DataTypes.STRING },
        { timestamps: false },
      );
      const DeepAward = this.sequelize.define(
        'DeepIncludeAward',
        { name: DataTypes.STRING },
        { timestamps: false },
      );

      DeepComment.belongsTo(DeepPost, { as: 'post', foreignKey: 'postId' });
      DeepPost.belongsTo(DeepAuthor, { as: 'author', foreignKey: 'authorId' });
      DeepAuthor.hasMany(DeepAward, { as: 'awards', foreignKey: 'authorId' });

      await this.sequelize.sync({ force: true });

      const [authors, posts, comments] = await Promise.all([
        DeepAuthor.bulkCreate(build('alice', 'bob')),
        DeepPost.bulkCreate(build('post 1', 'post 2')),
        DeepComment.bulkCreate(build('c1', 'c2', 'c3')),
      ]);

      await Promise.all([
        posts[0].update({ authorId: authors[0].id }),
        posts[1].update({ authorId: authors[1].id }),
        comments[0].update({ postId: posts[0].id }),
        comments[1].update({ postId: posts[1].id }),
        DeepAward.create({ name: 'award', authorId: authors[1].id }),
      ]);

      const result = await DeepComment.findAll({
        include: [
          {
            association: 'post',
            required: false,
            include: [
              {
                association: 'author',
                required: true,
                include: [
                  {
                    association: 'awards',
                    required: true,
                  },
                ],
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      expect(result.map((comment: any) => comment.name)).to.deep.equal(['c1', 'c2', 'c3']);
      expect(result[0].post).to.equal(null);
      expect(result[1].post.author.awards.map((award: any) => award.name)).to.deep.equal(['award']);
      expect(result[2].post).to.equal(null);
    });

    it('supports nested required includes below an optional include', async function () {
      const Leaf = this.sequelize.define(
        'NestedLeaf',
        { name: { type: DataTypes.STRING, primaryKey: true } },
        { timestamps: false },
      );
      this.Footnote.hasMany(Leaf, { as: 'leaves', foreignKey: 'footnoteName' });

      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('c1', 'c2')),
        this.Footnote.bulkCreate(build('f1', 'f2', 'f3')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[0]),
        posts[1].addComment(comments[1]),
        posts[0].addFootnote(footnotes[0]),
        posts[0].addFootnote(footnotes[1]),
        posts[1].addFootnote(footnotes[2]),
        Leaf.create({ name: 'l1', footnoteName: footnotes[0].name }),
      ]);

      const result = await this.Comment.findAll({
        include: [
          {
            association: 'post',
            required: false,
            include: [
              {
                association: 'footnotes',
                required: true,
                include: [
                  {
                    association: 'leaves',
                    required: true,
                    where: { '$post.footnotes.leaves.name$': 'l1' },
                  },
                ],
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      expect(result.map((comment: any) => comment.name)).to.deep.equal(['c1', 'c2']);
      expect(result[0].post.footnotes.map((footnote: any) => footnote.name)).to.deep.equal(['f1']);
      expect(result[1].post).to.equal(null);
    });

    it('supports a required nested include below a required many-to-many include', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, tags, colors] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('c1', 'c2', 'c3')),
        this.Tag.bulkCreate(build('atag')),
        this.Color.bulkCreate(build('red')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[0]),
        posts[1].addComment(comments[1]),
        posts[0].addTag(tags[0]),
        tags[0].setColor(colors[0]),
      ]);

      const result = await this.Comment.findAll({
        include: [
          {
            association: 'post',
            required: false,
            include: [
              {
                association: 'tags',
                required: true,
                include: [
                  {
                    association: 'color',
                    required: true,
                    where: { '$post.tags.color.name$': 'red' },
                  },
                ],
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      expect(result.map((comment: any) => comment.name)).to.deep.equal(['c1', 'c2', 'c3']);
      expect(result[0].post.tags.map((tag: any) => tag.name)).to.deep.equal(['atag']);
      expect(result[0].post.tags[0].color.name).to.equal('red');
      expect(result[1].post).to.equal(null);
      expect(result[2].post).to.equal(null);
    });

    it('expands replacements and honors custom on in required nested include conditions', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[1].addFootnote(footnotes[0]),
      ]);

      const withReplacement = await this.Comment.findAll({
        replacements: { one: 1 },
        include: [
          {
            model: this.Post,
            required: false,
            include: [
              {
                model: this.Footnote,
                required: true,
                where: literal('1 = :one'),
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      expect(withReplacement.map((comment: any) => comment.name)).to.deep.equal(['a', 'b', 'c']);
      expect(withReplacement[2].post.name).to.equal('post 2');

      const withFalseOn = await this.Comment.findAll({
        include: [
          {
            model: this.Post,
            required: false,
            include: [
              {
                model: this.Footnote,
                required: true,
                on: literal('1 = 0'),
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      expect(withFalseOn.map((comment: any) => comment.name)).to.deep.equal(['a', 'b', 'c']);
      expect(withFalseOn.every((comment: any) => comment.post === null)).to.equal(true);

      await footnotes[0].destroy();
      await this.Footnote.create({ name: 'null foreign key', postId: null });

      const withNullableForeignKeyOn = await this.Comment.findAll({
        include: [
          {
            model: this.Post,
            required: false,
            include: [
              {
                model: this.Footnote,
                required: true,
                on: literal('1 = 1'),
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      expect(withNullableForeignKeyOn.map((comment: any) => comment.name)).to.deep.equal([
        'a',
        'b',
        'c',
      ]);
      expect(withNullableForeignKeyOn[2].post.name).to.equal('post 2');
    });

    it('supports include.or in a required nested include with a nullable foreign key', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        this.Footnote.create({ name: 'null foreign key', postId: null }),
      ]);

      const result = await this.Comment.findAll({
        include: [
          {
            model: this.Post,
            required: false,
            include: [
              {
                model: this.Footnote,
                required: true,
                where: { name: 'null foreign key' },
                or: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      expect(result.map((comment: any) => comment.name)).to.deep.equal(['a', 'b', 'c']);
      expect(result[0].post).to.equal(null);
      expect(result[1].post.name).to.equal('post 1');
      expect(result[1].post.footnotes.map((footnote: any) => footnote.name)).to.deep.equal([
        'null foreign key',
      ]);
      expect(result[2].post.name).to.equal('post 2');
      expect(result[2].post.footnotes.map((footnote: any) => footnote.name)).to.deep.equal([
        'null foreign key',
      ]);
    });

    it('supports required nested include conditions that reference the optional parent', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[1].addFootnote(footnotes[0]),
      ]);

      const results = await Promise.all(
        [{ where: { '$post.name$': 'post 2' } }, { on: { '$post.name$': 'post 2' } }].map(
          condition =>
            this.Comment.findAll({
              attributes: ['name'],
              include: [
                {
                  model: this.Post,
                  required: false,
                  include: [
                    {
                      model: this.Footnote,
                      required: true,
                      ...condition,
                    },
                  ],
                },
              ],
              order: ['name'],
              limit: 5,
            }),
        ),
      );

      for (const result of results) {
        expect(result.map((comment: any) => comment.name)).to.deep.equal(['a', 'b', 'c']);
        expect(result[0].post).to.equal(null);
        expect(result[1].post).to.equal(null);
        expect(result[2].post.name).to.equal('post 2');
      }
    });

    it('supports required nested includes without a primary key', async function () {
      const Comment = this.sequelize.define(
        'NoPkComment',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          postId: DataTypes.INTEGER,
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Post = this.sequelize.define(
        'NoPkPost',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Footnote = this.sequelize.define(
        'NoPkFootnote',
        { name: DataTypes.STRING },
        { timestamps: false, noPrimaryKey: true },
      );

      Comment.belongsTo(Post, { as: 'post', foreignKey: 'postId' });
      Post.hasMany(Footnote, { as: 'footnotes', foreignKey: 'postId' });

      await this.sequelize.sync({ force: true });

      const post = await Post.create({ name: 'post' });
      await Comment.create({ name: 'comment', postId: post.id });
      await Footnote.create({ name: 'footnote', postId: post.id });

      const result = await Comment.findAll({
        raw: true,
        include: [
          {
            association: 'post',
            required: false,
            include: [{ association: 'footnotes', required: true }],
          },
        ],
        limit: 5,
      });

      expect(result).to.have.length(1);
      expect(result[0]['post.name']).to.equal('post');
    });

    it('uses the belongsTo targetKey for a required nested belongsTo include', async function () {
      const User = this.sequelize.define(
        'TargetKeyUser',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          code: { type: DataTypes.STRING, unique: true },
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Post = this.sequelize.define(
        'TargetKeyPost',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          userCode: DataTypes.STRING,
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Footnote = this.sequelize.define(
        'TargetKeyFootnote',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          postId: DataTypes.INTEGER,
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Comment = this.sequelize.define(
        'TargetKeyComment',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          postId: DataTypes.INTEGER,
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );

      Post.belongsTo(User, { as: 'user', foreignKey: 'userCode', targetKey: 'code' });
      Post.hasMany(Footnote, { as: 'footnotes', foreignKey: 'postId' });
      Comment.belongsTo(Post, { as: 'post', foreignKey: 'postId' });

      await this.sequelize.sync({ force: true });

      const user = await User.create({ code: 'user-code', name: 'user' });
      const post = await Post.create({ userCode: user.code, name: 'post' });
      const comment = await Comment.create({ postId: post.id, name: 'comment' });
      await Footnote.create({ postId: post.id, name: 'footnote' });

      const result = await Comment.findOne({
        where: { id: comment.id },
        include: [
          {
            association: 'post',
            required: false,
            include: [
              { association: 'footnotes', required: true },
              { association: 'user', required: true, subQuery: false },
            ],
          },
        ],
        limit: 5,
      });

      expect(result.post.name).to.equal('post');
      expect(result.post.user.name).to.equal('user');
    });

    it('supports right join on an optional association with a nested required association', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[1].addFootnote(footnotes[0]),
      ]);

      const result = await this.Comment.findAll({
        include: [
          {
            model: this.Post,
            required: false,
            right: true,
            include: [
              {
                model: this.Footnote,
                required: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 5,
      });

      if (this.sequelize.dialect.supports['RIGHT JOIN']) {
        expect(result.map((comment: any) => comment.name)).to.deep.equal(['c']);
      } else {
        expect(result.map((comment: any) => comment.name)).to.deep.equal(['a', 'b', 'c']);
      }
    });

    it('supports filtering and ordering by a required sibling association within an optional include', async function () {
      await this.sequelize.sync({ force: true });

      const [users, posts, comments, footnotes] = await Promise.all([
        this.User.bulkCreate(build('alice', 'bob')),
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        users[0].addPost(posts[0]),
        users[1].addPost(posts[1]),
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[0].addFootnote(footnotes[0]),
      ]);

      const include = [
        {
          association: 'post',
          required: false,
          include: [
            { association: 'footnotes', required: true },
            { association: 'user', required: true },
          ],
        },
      ];

      const filtered = await this.Comment.findAll({
        where: { '$post.user.name$': 'alice' },
        include,
        order: ['name'],
        limit: 3,
      });

      expect(filtered.map((comment: any) => comment.name)).to.deep.equal(['b']);

      const ordered = await this.Comment.findAll({
        include,
        order: [
          ['post', 'user', 'name', 'ASC'],
          ['name', 'ASC'],
        ],
        limit: 3,
      });

      expect(ordered.map((comment: any) => comment.name).sort()).to.deep.equal(['a', 'b', 'c']);
    });

    it('supports optional include with required nested association when join key is not selected', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments, footnotes] = await Promise.all([
        this.Post.bulkCreate(build('post 1', 'post 2')),
        this.Comment.bulkCreate(build('a', 'b', 'c')),
        this.Footnote.bulkCreate(build('footnote')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[1]),
        posts[1].addComment(comments[2]),
        posts[1].addFootnote(footnotes[0]),
      ]);

      const result = await this.Comment.findAll({
        attributes: ['name'],
        include: [
          {
            model: this.Post,
            required: false,
            include: [
              {
                model: this.Footnote,
                required: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 3,
      });

      expect(result.map((comment: any) => comment.name)).to.deep.equal(['a', 'b', 'c']);
    });

    it('supports 2 required many-to-many association', async function () {
      await this.sequelize.sync({ force: true });

      const [projects, users, tasks] = await Promise.all([
        this.Project.bulkCreate(build('alpha', 'bravo', 'charlie', 'delta')),
        this.User.bulkCreate(build('Alice', 'Bob', 'David')),
        this.Task.bulkCreate(build('a', 'c', 'd')),
      ]);

      await Promise.all([
        projects[0].addUser(users[0]),
        projects[0].addTask(tasks[0]),
        projects[1].addUser(users[1]),
        projects[2].addTask(tasks[1]),
        projects[3].addUser(users[2]),
        projects[3].addTask(tasks[2]),
      ]);

      const result = await this.Project.findAll({
        include: [
          {
            model: this.User,
            required: true,
          },
          {
            model: this.Task,
            required: true,
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('delta');
    });

    /*
     * one-to-many
     */
    it('supports required one-to-many association', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments] = await Promise.all([
        this.Post.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.Comment.bulkCreate(build('comment0', 'comment1')),
      ]);

      await Promise.all([posts[0].addComment(comments[0]), posts[2].addComment(comments[1])]);

      const result = await this.Post.findAll({
        include: [
          {
            model: this.Comment,
            required: true,
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('charlie');
    });

    it('supports required one-to-many association with where clause', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments] = await Promise.all([
        this.Post.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.Comment.bulkCreate(build('comment0', 'comment1', 'comment2')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[0]),
        posts[1].addComment(comments[1]),
        posts[2].addComment(comments[2]),
      ]);

      const result = await this.Post.findAll({
        include: [
          {
            model: this.Comment,
            required: true,
            where: {
              [Op.or]: [
                {
                  name: 'comment0',
                },
                {
                  name: 'comment2',
                },
              ],
            },
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('charlie');
    });

    it('supports required one-to-many association with where clause (findOne)', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, comments] = await Promise.all([
        this.Post.bulkCreate(build('alpha', 'bravo', 'charlie')),
        this.Comment.bulkCreate(build('comment0', 'comment1', 'comment2')),
      ]);

      await Promise.all([
        posts[0].addComment(comments[0]),
        posts[1].addComment(comments[1]),
        posts[2].addComment(comments[2]),
      ]);

      const post = await this.Post.findOne({
        include: [
          {
            model: this.Comment,
            required: true,
            where: {
              name: 'comment2',
            },
          },
        ],
      });

      expect(post.name).to.equal('charlie');
    });

    it('supports 2 levels of required one-to-many associations', async function () {
      await this.sequelize.sync({ force: true });

      const [users, posts, comments] = await Promise.all([
        this.User.bulkCreate(build('Alice', 'Bob', 'Charlotte', 'David')),
        this.Post.bulkCreate(build('post0', 'post1', 'post2')),
        this.Comment.bulkCreate(build('comment0', 'comment1', 'comment2')),
      ]);

      await Promise.all([
        users[0].addPost(posts[0]),
        users[1].addPost(posts[1]),
        users[3].addPost(posts[2]),
        posts[0].addComment(comments[0]),
        posts[2].addComment(comments[2]),
      ]);

      const result = await this.User.findAll({
        include: [
          {
            model: this.Post,
            required: true,
            include: [
              {
                model: this.Comment,
                required: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('David');
    });

    /*
     * mixed many-to-many, one-to-many and many-to-one
     */
    it('supports required one-to-many association with nested required many-to-many association', async function () {
      await this.sequelize.sync({ force: true });

      const [users, posts, tags] = await Promise.all([
        this.User.bulkCreate(build('Alice', 'Bob', 'Charlotte', 'David')),
        this.Post.bulkCreate(build('alpha', 'charlie', 'delta')),
        this.Tag.bulkCreate(build('atag', 'btag', 'dtag')),
      ]);

      await Promise.all([
        users[0].addPost(posts[0]),
        users[2].addPost(posts[1]),
        users[3].addPost(posts[2]),
        posts[0].addTag([tags[0]]),
        posts[2].addTag([tags[2]]),
      ]);

      const result = await this.User.findAll({
        include: [
          {
            model: this.Post,
            required: true,
            include: [
              {
                model: this.Tag,
                required: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('David');
    });

    it('supports required many-to-many association with nested required one-to-many association', async function () {
      await this.sequelize.sync({ force: true });

      const [projects, users, posts] = await Promise.all([
        this.Project.bulkCreate(build('alpha', 'bravo', 'charlie', 'delta')),
        this.User.bulkCreate(build('Alice', 'Bob', 'David')),
        this.Post.bulkCreate(build('post0', 'post1', 'post2')),
      ]);

      await Promise.all([
        projects[0].addUser(users[0]),
        projects[1].addUser(users[1]),
        projects[3].addUser(users[2]),
        users[0].addPost([posts[0]]),
        users[2].addPost([posts[2]]),
      ]);

      const result = await this.Project.findAll({
        include: [
          {
            model: this.User,
            required: true,
            include: [
              {
                model: this.Post,
                required: true,
                duplicating: true,
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('delta');
    });

    it('supports required many-to-one association with nested many-to-many association with where clause', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, users, hobbies] = await Promise.all([
        this.Post.bulkCreate(build('post0', 'post1', 'post2', 'post3')),
        this.User.bulkCreate(build('Alice', 'Bob', 'Charlotte', 'David')),
        this.Hobby.bulkCreate(build('archery', 'badminton')),
      ]);

      await Promise.all([
        posts[0].setUser(users[0]),
        posts[1].setUser(users[1]),
        posts[3].setUser(users[3]),
        users[0].addHobby(hobbies[0]),
        users[1].addHobby(hobbies[1]),
        users[3].addHobby(hobbies[0]),
      ]);

      const result = await this.Post.findAll({
        include: [
          {
            model: this.User,
            required: true,
            include: [
              {
                model: this.Hobby,
                where: {
                  name: 'archery',
                },
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('post3');
    });

    it('supports required many-to-one association with nested many-to-many association with through.where clause', async function () {
      await this.sequelize.sync({ force: true });

      const [posts, users, hobbies] = await Promise.all([
        this.Post.bulkCreate(build('post0', 'post1', 'post2', 'post3')),
        this.User.bulkCreate(build('Alice', 'Bob', 'Charlotte', 'David')),
        this.Hobby.bulkCreate(build('archery', 'badminton')),
      ]);

      await Promise.all([
        posts[0].setUser(users[0]),
        posts[1].setUser(users[1]),
        posts[3].setUser(users[3]),
        users[0].addHobby(hobbies[0]),
        users[1].addHobby(hobbies[1]),
        users[3].addHobby(hobbies[0]),
      ]);

      const result = await this.Post.findAll({
        include: [
          {
            model: this.User,
            required: true,
            include: [
              {
                model: this.Hobby,
                required: true,
                through: {
                  where: {
                    hobbyName: 'archery',
                  },
                },
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('post3');
    });

    it('supports required many-to-one association with multiple nested associations with where clause', async function () {
      await this.sequelize.sync({ force: true });

      const [comments, posts, users, tags] = await Promise.all([
        this.Comment.bulkCreate(
          build('comment0', 'comment1', 'comment2', 'comment3', 'comment4', 'comment5'),
        ),
        this.Post.bulkCreate(build('post0', 'post1', 'post2', 'post3', 'post4')),
        this.User.bulkCreate(build('Alice', 'Bob')),
        this.Tag.bulkCreate(build('tag0', 'tag1')),
      ]);

      await Promise.all([
        comments[0].setPost(posts[0]),
        comments[1].setPost(posts[1]),
        comments[3].setPost(posts[2]),
        comments[4].setPost(posts[3]),
        comments[5].setPost(posts[4]),
        posts[0].addTag(tags[0]),
        posts[3].addTag(tags[0]),
        posts[4].addTag(tags[0]),
        posts[1].addTag(tags[1]),
        posts[0].setUser(users[0]),
        posts[2].setUser(users[0]),
        posts[4].setUser(users[0]),
        posts[1].setUser(users[1]),
      ]);

      const result = await this.Comment.findAll({
        include: [
          {
            model: this.Post,
            required: true,
            include: [
              {
                model: this.User,
                where: {
                  name: 'Alice',
                },
              },
              {
                model: this.Tag,
                where: {
                  name: 'tag0',
                },
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('comment5');
    });

    it('supports required many-to-one association with nested one-to-many association with where clause', async function () {
      await this.sequelize.sync({ force: true });

      const [comments, posts, footnotes] = await Promise.all([
        this.Comment.bulkCreate(build('comment0', 'comment1', 'comment2')),
        this.Post.bulkCreate(build('post0', 'post1', 'post2')),
        this.Footnote.bulkCreate(build('footnote0', 'footnote1', 'footnote2')),
      ]);

      await Promise.all([
        comments[0].setPost(posts[0]),
        comments[1].setPost(posts[1]),
        comments[2].setPost(posts[2]),
        posts[0].addFootnote(footnotes[0]),
        posts[1].addFootnote(footnotes[1]),
        posts[2].addFootnote(footnotes[2]),
      ]);

      const result = await this.Comment.findAll({
        include: [
          {
            model: this.Post,
            required: true,
            include: [
              {
                model: this.Footnote,
                where: {
                  [Op.or]: [
                    {
                      name: 'footnote0',
                    },
                    {
                      name: 'footnote2',
                    },
                  ],
                },
              },
            ],
          },
        ],
        order: ['name'],
        limit: 1,
        offset: 1,
      });

      expect(result.length).to.equal(1);
      expect(result[0].name).to.equal('comment2');
    });
  });
});
