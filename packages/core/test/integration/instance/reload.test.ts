import type {
  CreationOptional,
  HasManyCreateAssociationMixin,
  HasManySetAssociationsMixin,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, InstanceError, Model, Op, sql } from '@sequelize/core';
import { Attribute, BelongsTo, HasMany, NotNull, Table } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { describe } from 'mocha';
import {
  beforeAll2,
  createSingleTransactionalTestSequelizeInstance,
  sequelize,
  setResetMode,
  useFakeTimers,
} from '../support.js';

describe('Model#reload', () => {
  context('test-shared models', () => {
    setResetMode('destroy');

    const vars = beforeAll2(async () => {
      const clock = useFakeTimers();

      class Book extends Model<InferAttributes<Book>, InferCreationAttributes<Book>> {
        declare id: CreationOptional<number>;
        declare updatedAt: CreationOptional<Date>;

        @Attribute(DataTypes.STRING)
        declare title: string | null;

        @Attribute(DataTypes.INTEGER)
        declare integer1: number | null;

        @Attribute(DataTypes.INTEGER)
        declare integer2: number | null;

        declare pages?: NonAttribute<Page[]>;
        declare setPages: HasManySetAssociationsMixin<Page, Page['id']>;
      }

      class Page extends Model<InferAttributes<Page>, InferCreationAttributes<Page>> {
        declare id: CreationOptional<number>;
        declare updatedAt: CreationOptional<Date>;

        @Attribute(DataTypes.STRING)
        declare content: string | null;

        @BelongsTo(() => Book, {
          foreignKey: 'bookId',
          inverse: {
            as: 'pages',
            type: 'hasMany',
          },
        })
        declare book?: NonAttribute<Book | null>;

        declare bookId: number | null;
      }

      sequelize.addModels([Book, Page]);

      await sequelize.sync({ force: true });

      return { Book, Page, clock };
    });

    afterEach(() => {
      vars.clock.reset();
    });

    after(() => {
      vars.clock.restore();
    });

    it('returns a reference to the same instance instead of creating a new one', async () => {
      const original = await vars.Book.create({ title: 'Book Title 1' });
      await original.update({ title: 'Book Title 2' });
      const updated = await original.reload();
      expect(updated).to.equal(original);
    });

    it('updates local value based on the values in the database', async () => {
      const originalBook = await vars.Book.create({ title: 'Title 1' });
      const updatedBook = await vars.Book.findByPk(originalBook.id, { rejectOnEmpty: true });
      await updatedBook.update({ title: 'Title 2' });

      // We used a different reference when calling update, so originalBook is now out of sync
      expect(originalBook.title).to.equal('Title 1');
      await originalBook.reload();
      expect(originalBook.title).to.equal('Title 2');
    });

    it('uses its own "where" condition', async () => {
      const book1 = await vars.Book.create({ title: 'First Book' });
      const book2 = await vars.Book.create({ title: 'Second Book' });

      const primaryKey = book1.get('id');

      await book1.reload();
      expect(book1.get('id')).to.equal(primaryKey);

      // @ts-expect-error -- where is not a supported option in "reload"
      await book1.reload({ where: { id: book2.get('id') } });
      expect(book1.get('id')).to.equal(primaryKey).and.not.equal(book2.get('id'));
    });

    it('supports updating a subset of attributes', async () => {
      const book1 = await vars.Book.create({
        integer1: 1,
        integer2: 1,
      });

      await vars.Book.update(
        {
          integer1: 2,
          integer2: 2,
        },
        {
          where: {
            id: book1.get('id'),
          },
        },
      );

      const user = await book1.reload({
        attributes: ['integer1'],
      });

      expect(user.get('integer1')).to.equal(2);
      expect(user.get('integer2')).to.equal(1);
    });

    it('updates timestamp attributes', async () => {
      const originalBook = await vars.Book.create({ title: 'Title 1' });
      const originallyUpdatedAt = originalBook.updatedAt;

      // Wait for a second, so updatedAt will actually be different
      vars.clock.tick(1000);
      const updatedBook = await vars.Book.findByPk(originalBook.id, { rejectOnEmpty: true });
      await updatedBook.update({ title: 'Title 2' });
      await originalBook.reload();
      expect(originalBook.updatedAt).to.be.above(originallyUpdatedAt);
      expect(updatedBook.updatedAt).to.be.above(originallyUpdatedAt);
    });

    it('returns an error when reload fails', async () => {
      const user = await vars.Book.create({ title: 'Title' });
      await user.destroy();

      await expect(user.reload()).to.be.rejectedWith(
        InstanceError,
        'Instance could not be reloaded because it does not exist anymore (find call returned null)',
      );
    });

    it('updates internal options of the instance', async () => {
      const { Book, Page } = vars;

      const [book, page] = await Promise.all([
        Book.create({ title: 'A very old book' }),
        Page.create(),
      ]);

      await book.setPages([page]);

      const fetchedBook = await Book.findOne({
        where: { id: book.id },
        rejectOnEmpty: true,
      });

      // @ts-expect-error -- testing internal option
      const oldOptions = fetchedBook._options;

      await fetchedBook.reload({
        include: [Page],
      });

      // @ts-expect-error -- testing internal option
      expect(oldOptions).not.to.equal(fetchedBook._options);
      // @ts-expect-error -- testing internal option
      expect(fetchedBook._options.include.length).to.equal(1);
      expect(fetchedBook.pages!.length).to.equal(1);

      // @ts-expect-error -- type this correctly
      expect(fetchedBook.get({ plain: true }).pages!.length).to.equal(1);
    });

    it('reloads included associations', async () => {
      const { Book, Page } = vars;

      const [book, page] = await Promise.all([
        Book.create({ title: 'A very old book' }),
        Page.create({ content: 'om nom nom' }),
      ]);

      await book.setPages([page]);

      const leBook = await Book.findOne({
        where: { id: book.id },
        include: [Page],
        rejectOnEmpty: true,
      });

      const page0 = await page.update({ content: 'something totally different' });
      expect(leBook.pages!.length).to.equal(1);
      expect(leBook.pages![0].content).to.equal('om nom nom');
      expect(page0.content).to.equal('something totally different');

      await leBook.reload();
      expect(leBook.pages!.length).to.equal(1);
      expect(leBook.pages![0].content).to.equal('something totally different');
      expect(page0.content).to.equal('something totally different');
    });

    it('should set an association to null after deletion, 1-1', async () => {
      const { Book, Page } = vars;

      const page = await Page.create(
        {
          content: 'the brand',
          // @ts-expect-error -- TODO: properly type this
          book: {
            title: 'hello',
          },
        },
        { include: [Book] },
      );

      const reloadedPage = await Page.findOne({
        where: { id: page.id },
        include: [Book],
        rejectOnEmpty: true,
      });

      expect(reloadedPage.book).not.to.be.null;
      await page.book!.destroy();
      await reloadedPage.reload();
      expect(reloadedPage.book).to.be.null;
    });

    it('should set an association to empty after all deletion, 1-N', async () => {
      const { Book, Page } = vars;

      const book = await Book.create(
        {
          title: 'title',
          // @ts-expect-error -- TODO: properly type this
          pages: [
            {
              content: 'page 1',
            },
            {
              content: 'page 2',
            },
          ],
        },
        { include: [Page] },
      );

      const refetchedBook = await Book.findOne({
        where: { id: book.id },
        include: [Page],
        rejectOnEmpty: true,
      });

      expect(refetchedBook.pages).not.to.be.empty;
      await refetchedBook.pages![1].destroy();
      await refetchedBook.pages![0].destroy();

      await refetchedBook.reload();
      expect(refetchedBook.pages).to.be.empty;
    });

    it('changed should be false after reload', async () => {
      const account0 = await vars.Book.create({ title: 'Title 1' });
      account0.title = 'Title 2';
      // @ts-expect-error -- TODO: rework "changed" to avoid overloading
      expect(account0.changed()[0]).to.equal('title');
      const account = await account0.reload();
      expect(account.changed()).to.equal(false);
    });
  });

  context('test-specific models', () => {
    if (sequelize.dialect.supports.transactions) {
      it('supports transactions', async () => {
        const transactionSequelize =
          await createSingleTransactionalTestSequelizeInstance(sequelize);

        class User extends Model<InferAttributes<User>> {
          @Attribute(DataTypes.STRING)
          @NotNull
          declare username: string;
        }

        transactionSequelize.addModels([User]);

        await transactionSequelize.sync({ force: true });
        const user = await User.create({ username: 'foo' });
        const t = await transactionSequelize.startUnmanagedTransaction();
        try {
          await User.update({ username: 'bar' }, { where: { username: 'foo' }, transaction: t });
          const user1 = await user.reload();
          expect(user1.username).to.equal('foo');
          const user0 = await user1.reload({ transaction: t });
          expect(user0.username).to.equal('bar');
        } finally {
          await t.rollback();
        }
      });
    }

    it('is disallowed if no primary key is present', async () => {
      const Foo = sequelize.define('Foo', {}, { noPrimaryKey: true });
      await Foo.sync({ force: true });

      const instance = await Foo.create({});
      await expect(instance.reload()).to.be.rejectedWith(
        'but the model does not have a primary key attribute definition.',
      );
    });

    it('should inject default scope when reloading', async () => {
      class Bar extends Model<InferAttributes<Bar>> {
        @Attribute(DataTypes.STRING)
        @NotNull
        declare name: string;

        declare fooId: number;
      }

      @Table({
        defaultScope: {
          include: [{ model: Bar }],
        },
      })
      class Foo extends Model<InferAttributes<Foo>, InferCreationAttributes<Foo>> {
        declare id: CreationOptional<number>;

        @HasMany(() => Bar, 'fooId')
        declare bars?: NonAttribute<Bar[]>;

        declare createBar: HasManyCreateAssociationMixin<Bar, 'fooId'>;
      }

      sequelize.addModels([Foo, Bar]);
      await sequelize.sync();

      const foo = await Foo.create();
      await foo.createBar({ name: 'bar' });

      const fooFromFind = await Foo.findByPk(foo.id, { rejectOnEmpty: true });

      expect(fooFromFind.bars).to.be.ok;
      expect(fooFromFind.bars![0].name).to.equal('bar');

      await foo.reload();

      expect(foo.bars).to.be.ok;
      expect(foo.bars![0].name).to.equal('bar');
    });
  });

  context('instances loaded through an include', () => {
    setResetMode('destroy');

    const vars = beforeAll2(async () => {
      class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
        declare id: CreationOptional<number>;

        declare posts?: NonAttribute<Post[]>;
      }

      class Post extends Model<InferAttributes<Post>, InferCreationAttributes<Post>> {
        declare id: CreationOptional<number>;

        @Attribute(DataTypes.STRING)
        declare city: string | null;

        @BelongsTo(() => User, { foreignKey: 'userId', inverse: { as: 'posts', type: 'hasMany' } })
        declare user?: NonAttribute<User>;

        declare userId: number | null;

        @BelongsTo(() => Venue, 'venueId')
        declare venue?: NonAttribute<Venue | null>;

        declare venueId: number | null;

        @HasMany(() => Comment, 'postId')
        declare comments?: NonAttribute<Comment[]>;
      }

      class Comment extends Model<InferAttributes<Comment>, InferCreationAttributes<Comment>> {
        declare id: CreationOptional<number>;

        declare postId: number | null;
      }

      class Venue extends Model<InferAttributes<Venue>, InferCreationAttributes<Venue>> {
        declare id: CreationOptional<number>;

        @Attribute(DataTypes.STRING)
        declare city: string | null;

        @BelongsTo(() => User, 'ownerId')
        declare owner?: NonAttribute<User | null>;

        declare ownerId: number | null;

        @HasMany(() => Owner, 'venueId')
        declare owners?: NonAttribute<Owner[]>;
      }

      class Owner extends Model<InferAttributes<Owner>, InferCreationAttributes<Owner>> {
        declare id: CreationOptional<number>;

        @Attribute(DataTypes.STRING)
        declare city: string | null;

        declare venueId: number | null;

        declare nodeId: number | null;

        declare otherNodeId: number | null;
      }

      class Node extends Model<InferAttributes<Node>, InferCreationAttributes<Node>> {
        declare id: CreationOptional<number>;

        @HasMany(() => Node, { foreignKey: 'parentId', inverse: { as: 'parent' } })
        declare children?: NonAttribute<Node[]>;

        declare parent?: NonAttribute<Node | null>;

        declare parentId: number | null;

        @Attribute(DataTypes.STRING)
        declare groupName: string | null;
      }

      sequelize.addModels([User, Post, Comment, Venue, Owner, Node]);
      // no constraints, as MSSQL rejects two cascading keys to the same table
      Owner.belongsTo(Node, { as: Node.name, foreignKey: 'nodeId', foreignKeyConstraints: false });
      Owner.belongsTo(Node, {
        as: 'otherNode',
        foreignKey: 'otherNodeId',
        foreignKeyConstraints: false,
      });
      await sequelize.sync({ force: true });

      Venue.addScope('ownersOfCity', {
        include: [{ association: 'owners', on: { city: { [Op.col]: 'Venue.city' } } }],
      });
      Venue.addScope('ownersOfTrimmedCity', {
        include: [{ association: 'owners', on: { city: sql.fn('trim', sql.col('Venue.city')) } }],
      });
      Node.addScope('withPeers', {
        // the decorators rename this self-referencing class, so its model name is not "Node"
        include: [
          { association: 'children', on: { groupName: sql.col(`${Node.name}.groupName`) } },
        ],
      });
      Node.addScope('childrenIfInGroup', {
        include: [
          {
            association: 'children',
            on: { parentId: sql.col(`${Node.name}.id`), [`$${Node.name}.groupName$`]: 'a' },
          },
        ],
      });

      return { User, Post, Comment, Venue, Owner, Node };
    });

    beforeEach(async () => {
      const user = await vars.User.create();
      const post = await vars.Post.create({ city: 'Utrecht', userId: user.id });
      await vars.Comment.create({ postId: post.id });
      await vars.Venue.create({ city: 'Utrecht' });
    });

    for (const [name, on] of [
      ['sql.col', { city: sql.col('posts.city') }],
      ['Op.col', { city: { [Op.col]: 'posts.city' } }],
      ['sql.fn', { city: sql.fn('trim', sql.col('posts.city')) }],
      ['an association path', { city: sql.attribute('$posts.city$') }],
      ['a "$a.b$" key', { '$posts.city$': sql.col('posts->venue.city') }],
      ['a sql template', { city: sql`${sql.col('posts.city')}` }],
      ['sql.where', sql.where(sql.col('posts->venue.city'), Op.eq, sql.col('posts.city'))],
    ] as const) {
      it(`resolves the include alias in a nested "on" using ${name}`, async () => {
        const user = await vars.User.findOne({
          include: [{ association: 'posts', include: [{ association: 'venue', on }] }],
          rejectOnEmpty: true,
        });
        const post = user.posts![0];

        await vars.Venue.update({ city: 'Gouda' }, { where: { city: 'Utrecht' } });
        await vars.Post.update({ city: 'Gouda' }, { where: { id: post.id } });

        // reloading twice ensures the alias is not lost by the first reload
        await post.reload();
        await post.reload({ order: [['city', 'ASC']] });

        expect(post.city).to.equal('Gouda');
        expect(post.venue?.city).to.equal('Gouda');
      });
    }

    it('keeps the model name as the table alias, so references to it still work', async () => {
      const user = await vars.User.findOne({
        include: [{ association: 'posts', include: ['venue'] }],
        rejectOnEmpty: true,
      });
      const post = user.posts![0];

      await vars.Post.update({ city: 'Gouda' }, { where: { id: post.id } });
      await post.reload({
        attributes: ['id', 'venueId', [sql.col('Post.city'), 'city']],
        order: [[sql.col('Post.city'), 'ASC']],
      });

      expect(post.city).to.equal('Gouda');
    });

    it('can reload with a required include filtered in a subquery', async () => {
      const user = await vars.User.findOne({
        include: [
          {
            association: 'posts',
            include: [
              { association: 'venue', on: { city: sql.col('posts.city') } },
              { association: 'comments', required: true, subQuery: true },
            ],
          },
        ],
        rejectOnEmpty: true,
      });
      const post = user.posts![0];

      await post.reload();

      expect(post.venue?.city).to.equal('Utrecht');
      expect(post.comments).to.have.length(1);
    });

    it('can reload when its own includes repeat the path it was loaded through', async () => {
      const { Node } = vars;

      const root = await Node.create();
      const child = await Node.create({ parentId: root.id });
      const grandchild = await Node.create({ parentId: child.id });
      const greatGrandchild = await Node.create({ parentId: grandchild.id });
      await Node.create({ parentId: greatGrandchild.id });

      const loaded = await Node.findByPk(root.id, {
        include: [
          {
            association: 'children',
            include: [
              {
                association: 'children',
                include: [{ association: 'children', include: [{ association: 'children' }] }],
              },
            ],
          },
        ],
        rejectOnEmpty: true,
      });
      const loadedGrandchild = loaded.children![0].children![0];

      await loadedGrandchild.reload();

      expect(loadedGrandchild.children![0].children).to.have.length(1);
    });

    it('resolves the full alias of an instance included more than one level deep', async () => {
      const venue = await vars.Venue.findOne({ rejectOnEmpty: true });
      await vars.Post.update({ venueId: venue.id }, { where: {} });

      const user = await vars.User.findOne({
        include: [
          {
            association: 'posts',
            include: [
              {
                association: 'venue',
                include: [
                  {
                    association: 'owner',
                    on: { id: { [Op.ne]: sql.col('posts->venue.id') } },
                  },
                ],
              },
            ],
          },
        ],
        rejectOnEmpty: true,
      });
      const loadedPost = user.posts![0];
      const loadedVenue = loadedPost.venue!;

      await loadedVenue.reload();
      await loadedPost.reload();

      expect(loadedVenue.city).to.equal('Utrecht');
      expect(loadedPost.venue?.city).to.equal('Utrecht');
    });

    it('can reload when a nested include has the same alias as the instance', async () => {
      const { Node } = vars;

      const root = await Node.create();
      const child = await Node.create({ parentId: root.id });
      await Node.create({ parentId: child.id });

      const loaded = await Node.findByPk(root.id, {
        include: [{ association: 'children', include: [{ association: 'children' }] }],
        rejectOnEmpty: true,
      });
      const loadedChild = loaded.children![0];

      await loadedChild.reload();

      expect(loadedChild.children).to.have.length(1);
    });

    // Oracle does not allow "AS" before a table alias
    for (const [name, subQuery] of [
      [
        'a subquery',
        () =>
          sql`(SELECT MIN(${sql.col('posts.city')}) FROM ${sql.identifier(vars.Post.table.tableName)} ${sql.identifier('posts')})`,
      ],
      [
        'a subquery composed of fragments',
        () =>
          sql`(${sql`SELECT MIN(${sql.identifier('city')})`} FROM ${sql.identifier(vars.Post.table.tableName)} ${sql.identifier('posts')} WHERE ${sql.col('posts.city')} <> ${'Utrecht'})`,
      ],
    ] as const) {
      it(`does not rewrite references to a table named like the alias in ${name}`, async () => {
        // "Gouda" is the city of another post: only the subquery's own table can yield it
        await vars.Post.create({ city: 'Gouda' });

        const user = await vars.User.findOne({
          include: [
            {
              association: 'posts',
              include: [
                {
                  association: 'venue',
                  on: { city: sql.col('posts.city') },
                  attributes: ['id', [subQuery(), 'city']],
                },
              ],
            },
          ],
          rejectOnEmpty: true,
        });
        const post = user.posts![0];

        await post.reload();

        expect(post.venue?.city).to.equal('Gouda');
      });
    }

    for (const scope of ['ownersOfCity', 'ownersOfTrimmedCity'] as const) {
      it(`resolves the alias in an include added by the scope "${scope}" one level deeper`, async () => {
        const venue = await vars.Venue.findOne({ rejectOnEmpty: true });
        await vars.Post.update({ venueId: venue.id }, { where: {} });
        await vars.Owner.create({ city: 'Utrecht' });
        await vars.Owner.create({ city: 'Gouda' });

        const user = await vars.User.findOne({
          include: [
            {
              association: 'posts',
              include: [{ model: vars.Venue.withScope(scope), as: 'venue' }],
            },
          ],
          rejectOnEmpty: true,
        });
        const post = user.posts![0];

        await vars.Venue.update({ city: 'Gouda' }, { where: { id: venue.id } });
        await post.reload();
        await post.reload();

        expect(post.venue?.owners?.map(owner => owner.city)).to.deep.equal(['Gouda']);
      });
    }

    it('resolves the alias in an include added by a scope to a self-join', async () => {
      const { Node } = vars;

      const root = await Node.create({ groupName: 'b' });
      await Node.create({ parentId: root.id, groupName: 'a' });
      await Node.create({ groupName: 'a' });

      const loaded = await Node.findByPk(root.id, {
        include: [{ model: Node.withScope('withPeers'), as: 'children' }],
        rejectOnEmpty: true,
      });
      const loadedChild = loaded.children![0];

      await loadedChild.reload();
      await loadedChild.reload();

      expect(loadedChild.children?.map(node => node.groupName)).to.deep.equal(['a', 'a']);
    });

    it('does not rewrite references to an include added while reloading', async () => {
      const { Node } = vars;

      const root = await Node.create();
      const child = await Node.create({ parentId: root.id });
      const grandchild = await Node.create({ parentId: child.id });

      const loaded = await Node.findByPk(grandchild.id, {
        include: ['parent'],
        rejectOnEmpty: true,
      });
      const loadedChild = loaded.parent!;

      Node.hooks.addListener(
        'beforeFind',
        options => {
          // joined under the same alias as the one the instance was loaded through
          options.include = [{ association: 'parent' }];
        },
        'add-include',
      );

      try {
        await loadedChild.reload({
          attributes: ['id', [sql.col('parent.id'), 'parentId']],
        });
      } finally {
        Node.hooks.removeListener('beforeFind', 'add-include');
      }

      expect(loadedChild.parentId).to.equal(root.id);
    });

    it('keeps "$Model.attribute$" pointing at the root in the scope of a self-join', async () => {
      const { Node } = vars;

      const root = await Node.create({ groupName: 'b' });
      const child = await Node.create({ parentId: root.id, groupName: 'a' });

      const loaded = await Node.findByPk(child.id, {
        include: [{ model: Node.withScope('childrenIfInGroup'), as: 'parent' }],
        rejectOnEmpty: true,
      });

      expect(loaded.parent?.children).to.have.length(1);
    });

    it('keeps "$Model.attribute$" pointing at an include aliased like the model', async () => {
      const { Node, Owner } = vars;

      const sibling = await Node.create({ groupName: 'a' });
      const scoped = await Node.create({ groupName: 'b' });
      await Node.create({ parentId: scoped.id });
      const owner = await Owner.create();
      await owner.update({ nodeId: sibling.id, otherNodeId: scoped.id });

      const loaded: any = await Owner.findByPk(owner.id, {
        include: [Node.name, { model: Node.withScope('childrenIfInGroup'), as: 'otherNode' }],
        rejectOnEmpty: true,
      });

      expect(loaded.otherNode.children).to.have.length(1);
    });

    it('keeps the model name as the alias of a separate include', async () => {
      const user = await vars.User.findOne({
        include: [
          {
            association: 'posts',
            separate: true,
            include: [{ association: 'venue', on: { city: sql.col('Post.city') } }],
          },
        ],
        rejectOnEmpty: true,
      });
      const post = user.posts![0];

      await post.reload();

      expect(post.venue?.city).to.equal('Utrecht');
    });

    it('does not pass the include alias on to separate includes', async () => {
      const { Node } = vars;

      const root = await Node.create();
      const child = await Node.create({ parentId: root.id });

      const loaded = await Node.findByPk(child.id, {
        include: [
          {
            association: 'parent',
            include: [
              {
                association: 'children',
                separate: true,
                // "parent" is the include of the separate query here, not the reloaded instance
                include: [{ association: 'parent', where: { id: sql.col('parent.id') } }],
              },
            ],
          },
        ],
        rejectOnEmpty: true,
      });
      const parent = loaded.parent!;

      await parent.reload();

      expect(parent.children).to.have.length(1);
    });
  });
});
