import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import * as Support from '../../support.js';

describe(Support.getTestDialectTeaser('Model'), () => {
  describe('create', () => {
    describe('include', () => {
      it('should create data for BelongsTo relations', async function () {
        const Product = this.sequelize.define(
          'Product',
          {
            title: DataTypes.STRING,
          },
          {
            hooks: {
              afterCreate(product: any) {
                product.isIncludeCreatedOnAfterCreate = Boolean(product.user && product.user.id);
              },
            },
          },
        );
        const User = this.sequelize.define(
          'User',
          {
            first_name: DataTypes.STRING,
            last_name: DataTypes.STRING,
          },
          {
            hooks: {
              beforeCreate(user: any, options: any) {
                user.createOptions = options;
              },
            },
          },
        );

        Product.belongsTo(User);

        await this.sequelize.sync({ force: true });

        const savedProduct = await Product.create(
          {
            title: 'Chair',
            user: {
              first_name: 'Mick',
              last_name: 'Broadstone',
            },
          },
          {
            include: [
              {
                model: User,
                myOption: 'option',
              },
            ],
          },
        );

        expect(savedProduct.id).to.be.a('number');
        expect(savedProduct.isIncludeCreatedOnAfterCreate).to.be.true;
        expect(savedProduct.user.createOptions.myOption).to.equal('option');
        expect(savedProduct.user.createOptions.parentRecord).to.equal(savedProduct);

        const persistedProduct = await Product.findOne({
          where: { id: savedProduct.id },
          include: [User],
        });

        expect(persistedProduct.user).to.be.ok;
        expect(persistedProduct.user.first_name).to.equal('Mick');
        expect(persistedProduct.user.last_name).to.equal('Broadstone');
      });

      it('saves the values that the `attributes` option of an include does not select', async function () {
        const User = this.sequelize.define('User', { name: DataTypes.STRING });
        const Task = this.sequelize.define(
          'Task',
          {
            id: { type: DataTypes.STRING, primaryKey: true },
            title: DataTypes.STRING,
            detail: DataTypes.STRING,
          },
          { scopes: { onlyTitle: { attributes: ['title'] } } },
        );

        User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });

        await this.sequelize.sync({ force: true });

        const includes = [
          { association: 'tasks', attributes: ['title'] },
          { association: 'tasks', attributes: [] },
          { model: Task.withScope('onlyTitle'), as: 'tasks' },
          { model: Task.withScope('onlyTitle'), as: 'tasks', separate: true },
        ];

        await Promise.all(
          includes.map(async (include, index) => {
            const values = { id: `task-${index}`, title: 'Title', detail: 'Detail' };
            const user = await User.create(
              { name: 'User', tasks: [values] },
              { include: [include] },
            );

            const task = await Task.findByPk(values.id, { rejectOnEmpty: true });
            expect(task.get({ plain: true })).to.include({ ...values, userId: user.id });
          }),
        );
      });

      it('saves the values of the through model if its `attributes` option is empty', async function () {
        const User = this.sequelize.define('User', { name: DataTypes.STRING });
        const Group = this.sequelize.define('Group', { name: DataTypes.STRING });
        const Membership = this.sequelize.define('Membership', { role: DataTypes.STRING });

        User.belongsToMany(Group, { as: 'groups', through: Membership });

        await this.sequelize.sync({ force: true });

        await User.create(
          { name: 'User', groups: [{ name: 'Group', Membership: { role: 'admin' } }] },
          { include: [{ association: 'groups', through: { attributes: [] } }] },
        );

        const membership = await Membership.findOne({ rejectOnEmpty: true });
        expect(membership.get('role')).to.equal('admin');
      });

      it('should create data for BelongsTo relations with no nullable FK', async function () {
        const Product = this.sequelize.define('Product', {
          title: DataTypes.STRING,
        });
        const User = this.sequelize.define('User', {
          first_name: DataTypes.STRING,
        });

        Product.belongsTo(User, {
          foreignKey: {
            allowNull: false,
          },
        });

        await this.sequelize.sync({ force: true });

        const savedProduct = await Product.create(
          {
            title: 'Chair',
            user: {
              first_name: 'Mick',
            },
          },
          {
            include: [
              {
                model: User,
              },
            ],
          },
        );

        expect(savedProduct.id).to.be.a('number');
        expect(savedProduct).to.exist;
        expect(savedProduct.title).to.equal('Chair');
        expect(savedProduct.user).to.exist;
        expect(savedProduct.user.first_name).to.equal('Mick');
      });

      it('should create data for BelongsTo relations with alias', async function () {
        const Product = this.sequelize.define('Product', {
          title: DataTypes.STRING,
        });
        const User = this.sequelize.define('User', {
          first_name: DataTypes.STRING,
          last_name: DataTypes.STRING,
        });

        const Creator = Product.belongsTo(User, { as: 'creator' });

        await this.sequelize.sync({ force: true });

        const savedProduct = await Product.create(
          {
            title: 'Chair',
            creator: {
              first_name: 'Matt',
              last_name: 'Hansen',
            },
          },
          {
            include: [Creator],
          },
        );

        const persistedProduct = await Product.findOne({
          where: { id: savedProduct.id },
          include: [Creator],
        });

        expect(savedProduct.id).to.be.a('number');
        expect(persistedProduct.creator).to.be.ok;
        expect(persistedProduct.creator.first_name).to.equal('Matt');
        expect(persistedProduct.creator.last_name).to.equal('Hansen');
      });

      it('should create data for HasMany relations', async function () {
        const Product = this.sequelize.define(
          'Product',
          {
            title: DataTypes.STRING,
          },
          {
            hooks: {
              afterCreate(product: any) {
                product.areIncludesCreatedOnAfterCreate =
                  product.tags &&
                  product.tags.every((tag: any) => {
                    return Boolean(tag.id);
                  });
              },
            },
          },
        );
        const Tag = this.sequelize.define(
          'Tag',
          {
            name: DataTypes.STRING,
          },
          {
            hooks: {
              afterCreate(tag: any, options: any) {
                tag.createOptions = options;
              },
            },
          },
        );

        Product.hasMany(Tag);

        await this.sequelize.sync({ force: true });

        const savedProduct = await Product.create(
          {
            id: 1,
            title: 'Chair',
            tags: [
              { id: 1, name: 'Alpha' },
              { id: 2, name: 'Beta' },
            ],
          },
          {
            include: [
              {
                model: Tag,
                myOption: 'option',
              },
            ],
          },
        );

        expect(savedProduct.id).to.be.a('number');
        expect(savedProduct.areIncludesCreatedOnAfterCreate).to.be.true;
        expect(savedProduct.tags[0].createOptions.myOption).to.equal('option');
        expect(savedProduct.tags[0].createOptions.parentRecord).to.equal(savedProduct);
        expect(savedProduct.tags[1].createOptions.myOption).to.equal('option');
        expect(savedProduct.tags[1].createOptions.parentRecord).to.equal(savedProduct);

        const persistedProduct = await Product.findOne({
          where: { id: savedProduct.id },
          include: [Tag],
        });

        expect(persistedProduct.tags).to.be.ok;
        expect(persistedProduct.tags.length).to.equal(2);
      });

      it('should create data for HasMany relations with alias', async function () {
        const Product = this.sequelize.define('Product', {
          title: DataTypes.STRING,
        });
        const Tag = this.sequelize.define('Tag', {
          name: DataTypes.STRING,
        });

        const Categories = Product.hasMany(Tag, { as: 'categories' });

        await this.sequelize.sync({ force: true });

        const savedProduct = await Product.create(
          {
            id: 1,
            title: 'Chair',
            categories: [
              { id: 1, name: 'Alpha' },
              { id: 2, name: 'Beta' },
            ],
          },
          {
            include: [Categories],
          },
        );

        const persistedProduct = await Product.findOne({
          where: { id: savedProduct.id },
          include: [Categories],
        });

        expect(persistedProduct.categories).to.be.ok;
        expect(persistedProduct.categories.length).to.equal(2);
      });

      it('should create data for HasOne relations', async function () {
        const User = this.sequelize.define('User', {
          username: DataTypes.STRING,
        });

        const Task = this.sequelize.define('Task', {
          title: DataTypes.STRING,
        });

        User.hasOne(Task);

        await this.sequelize.sync({ force: true });

        const savedUser = await User.create(
          {
            username: 'Muzzy',
            task: {
              title: 'Eat Clocks',
            },
          },
          {
            include: [Task],
          },
        );

        const persistedUser = await User.findOne({
          where: { id: savedUser.id },
          include: [Task],
        });

        expect(persistedUser.task).to.be.ok;
      });

      it('should create data for HasOne relations with alias', async function () {
        const User = this.sequelize.define('User', {
          username: DataTypes.STRING,
        });

        const Task = this.sequelize.define('Task', {
          title: DataTypes.STRING,
        });

        const Job = User.hasOne(Task, { as: 'job' });

        await this.sequelize.sync({ force: true });

        const savedUser = await User.create(
          {
            username: 'Muzzy',
            job: {
              title: 'Eat Clocks',
            },
          },
          {
            include: [Job],
          },
        );

        const persistedUser = await User.findOne({
          where: { id: savedUser.id },
          include: [Job],
        });

        expect(persistedUser.job).to.be.ok;
      });

      it('should create data for BelongsToMany relations', async function () {
        const User = this.sequelize.define(
          'User',
          {
            username: DataTypes.STRING,
          },
          {
            hooks: {
              afterCreate(user: any) {
                user.areIncludesCreatedOnAfterCreate =
                  user.tasks &&
                  user.tasks.every((task: any) => {
                    return Boolean(task.id);
                  });
              },
            },
          },
        );

        const Task = this.sequelize.define(
          'Task',
          {
            title: DataTypes.STRING,
            active: DataTypes.BOOLEAN,
          },
          {
            hooks: {
              afterCreate(task: any, options: any) {
                task.createOptions = options;
              },
            },
          },
        );

        User.belongsToMany(Task, { through: 'user_task' });
        Task.belongsToMany(User, { through: 'user_task' });

        await this.sequelize.sync({ force: true });

        const savedUser = await User.create(
          {
            username: 'John',
            tasks: [
              { title: 'Get rich', active: true },
              { title: 'Die trying', active: false },
            ],
          },
          {
            include: [
              {
                model: Task,
                myOption: 'option',
              },
            ],
          },
        );

        expect(savedUser.areIncludesCreatedOnAfterCreate).to.be.true;
        expect(savedUser.tasks[0].createOptions.myOption).to.equal('option');
        expect(savedUser.tasks[0].createOptions.parentRecord).to.equal(savedUser);
        expect(savedUser.tasks[1].createOptions.myOption).to.equal('option');
        expect(savedUser.tasks[1].createOptions.parentRecord).to.equal(savedUser);

        const persistedUser = await User.findOne({
          where: { id: savedUser.id },
          include: [Task],
        });

        expect(persistedUser.tasks).to.be.ok;
        expect(persistedUser.tasks.length).to.equal(2);
      });

      it('should create data for polymorphic BelongsToMany relations', async function () {
        const Post = this.sequelize.define(
          'Post',
          {
            title: DataTypes.STRING,
          },
          {
            tableName: 'posts',
            underscored: true,
          },
        );

        const Tag = this.sequelize.define(
          'Tag',
          {
            name: DataTypes.STRING,
          },
          {
            tableName: 'tags',
            underscored: true,
          },
        );

        const ItemTag = this.sequelize.define(
          'ItemTag',
          {
            tag_id: {
              type: DataTypes.INTEGER,
              references: {
                table: 'tags',
                key: 'id',
              },
            },
            taggable_id: {
              type: DataTypes.INTEGER,
              references: null,
            },
            taggable: {
              type: DataTypes.STRING,
            },
          },
          {
            tableName: 'item_tag',
            underscored: true,
          },
        );

        Post.belongsToMany(Tag, {
          as: 'tags',
          foreignKey: 'taggable_id',
          otherKey: 'tag_id',
          foreignKeyConstraints: false,
          inverse: {
            as: 'posts',
            foreignKeyConstraints: false,
          },
          through: {
            model: ItemTag,
            scope: {
              taggable: 'post',
            },
          },
        });

        await this.sequelize.sync({ force: true });

        const savedPost = await Post.create(
          {
            title: 'Polymorphic Associations',
            tags: [
              {
                name: 'polymorphic',
              },
              {
                name: 'associations',
              },
            ],
          },
          {
            include: [
              {
                model: Tag,
                as: 'tags',
                through: {
                  model: ItemTag,
                },
              },
            ],
          },
        );

        // The saved post should include the two tags
        expect(savedPost.tags.length).to.equal(2);
        // The saved post should be able to retrieve the two tags
        // using the convenience accessor methods
        const savedTags = await savedPost.getTags();
        // All nested tags should be returned
        expect(savedTags.length).to.equal(2);
        const itemTags = await ItemTag.findAll();
        // Two "through" models should be created
        expect(itemTags.length).to.equal(2);
        // And their polymorphic field should be correctly set to 'post'
        expect(itemTags[0].taggable).to.equal('post');
        expect(itemTags[1].taggable).to.equal('post');
      });

      it('should create data for BelongsToMany relations with alias', async function () {
        const User = this.sequelize.define('User', {
          username: DataTypes.STRING,
        });

        const Task = this.sequelize.define('Task', {
          title: DataTypes.STRING,
          active: DataTypes.BOOLEAN,
        });

        const Jobs = User.belongsToMany(Task, { through: 'user_job', as: 'jobs' });
        Task.belongsToMany(User, { through: 'user_job' });

        await this.sequelize.sync({ force: true });

        const savedUser = await User.create(
          {
            username: 'John',
            jobs: [
              { title: 'Get rich', active: true },
              { title: 'Die trying', active: false },
            ],
          },
          {
            include: [Jobs],
          },
        );

        const persistedUser = await User.findOne({
          where: { id: savedUser.id },
          include: [Jobs],
        });

        expect(persistedUser.jobs).to.be.ok;
        expect(persistedUser.jobs.length).to.equal(2);
      });
    });
  });
});
