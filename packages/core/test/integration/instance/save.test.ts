import type {
  CreationOptional,
  HasManySetAssociationsMixin,
  InferAttributes,
  InferCreationAttributes,
  ModelOptions,
  NonAttribute,
  Transaction,
} from '@sequelize/core';
import { DataTypes, Model, ValidationError, sql } from '@sequelize/core';
import {
  Attribute,
  BelongsTo,
  ColumnName,
  Default,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';
import { IsInt, Len } from '@sequelize/validator.js';
import { expect } from 'chai';
import { describe } from 'mocha';
import assert from 'node:assert';
import sinon from 'sinon';
import {
  beforeAll2,
  createSingleTransactionalTestSequelizeInstance,
  sequelize,
  setResetMode,
  useFakeTimers,
} from '../support.js';

describe('Model#save', () => {
  async function updateWithFailingAfterQuery(instance: Model, transaction?: Transaction) {
    const unhook = sequelize.hooks.addListener('afterQuery', options => {
      if (options.instance === instance) {
        throw new Error('after query');
      }
    });

    try {
      await instance.update({ title: 'generated' }, { hooks: false, transaction });
    } finally {
      unhook();
    }
  }

  context('test-shared models', () => {
    setResetMode('destroy');

    const vars = beforeAll2(async () => {
      const clock = useFakeTimers();

      class Book extends Model<InferAttributes<Book>, InferCreationAttributes<Book>> {
        declare id: CreationOptional<number>;
        declare updatedAt: CreationOptional<Date>;

        @Attribute(DataTypes.STRING)
        declare title: string | null;

        @Attribute(DataTypes.DATE)
        @Default(DataTypes.NOW)
        declare publishedAt: Date | null;

        @Attribute(DataTypes.INTEGER)
        declare integer1: number | null;

        @Attribute(DataTypes.INTEGER)
        declare integer2: number | null;

        @Attribute(DataTypes.INTEGER)
        @IsInt
        declare validateTest: number | null;

        @Attribute(DataTypes.STRING)
        @Len({ msg: 'Length failed.', args: [1, 20] })
        declare validateCustom: string | null;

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

    it('inserts an entry in the database', async () => {
      const { Book } = vars;

      const title = 'user';
      const user = Book.build({
        title,
        publishedAt: new Date(1984, 8, 23),
      });

      const books = await Book.findAll();
      expect(books).to.have.length(0);
      await user.save();
      const users0 = await Book.findAll();
      expect(users0).to.have.length(1);
      expect(users0[0].title).to.equal(title);
      expect(users0[0].publishedAt).to.be.instanceof(Date);
      expect(users0[0].publishedAt).to.equalDate(new Date(1984, 8, 23));
    });

    for (const operation of ['insert', 'update']) {
      it(`keeps changes made while an ${operation} is in progress`, async () => {
        const { Book } = vars;
        const book = operation === 'insert' ? Book.build() : await Book.create({ title: 'old' });
        book.title = 'first';

        // The query has already been built, but its result has not been applied yet.
        const unhook = sequelize.hooks.addListener('beforeQuery', options => {
          if (options.instance === book) {
            book.title = 'second';
          }
        });

        try {
          await book.save();
        } finally {
          unhook();
        }

        const stored = await Book.findByPk(book.id, { rejectOnEmpty: true });
        expect(stored.title).to.equal('first');
        expect(book.title).to.equal('second');
        expect(book.changed()).to.deep.equal(['title']);
        expect(book.previous('title')).to.equal('first');

        await book.save();
        expect(book.changed()).to.be.false;
        expect((await stored.reload()).title).to.equal('second');
      });
    }

    for (const [setter, nextTitle] of [
      ['set', 'display only'],
      ['set', 'old'],
      ['setDataValue', 'display only'],
      ['setDataValue', 'old'],
    ] as const) {
      it(`respects an explicit clear followed by ${setter}('title', '${nextTitle}')`, async () => {
        const { Book } = vars;
        const book = await Book.create({ title: 'old' });
        const unhook = Book.hooks.addListener('afterUpdate', instance => {
          if (nextTitle === 'display only') {
            instance.set('title', nextTitle);
          }

          instance.changed('title', false);
          // Repeating the display value is a no-op. Restoring the pre-save value is an edit.
          instance[setter]('title', nextTitle);
        });

        try {
          await book.update({ title: 'first' });
        } finally {
          unhook();
        }

        const edited = nextTitle === 'old';
        expect(book.previous('title')).to.equal('first');
        expect(book.changed('title')).to.equal(edited);
        await Book.update({ title: 'external' }, { where: { id: book.id } });
        book.integer1 = 1;
        await book.save();
        expect((await book.reload()).title).to.equal(edited ? 'old' : 'external');
      });
    }

    it('does not write back a value reloaded by an afterUpdate hook', async () => {
      const { Book } = vars;
      const book = await Book.create({ title: 'old' });
      const unhook = Book.hooks.addListener('afterUpdate', async instance => {
        await instance.reload();
      });

      try {
        await book.update({ title: sql.fn('upper', 'first') }, { returning: false });
      } finally {
        unhook();
      }

      expect(book.title).to.equal('FIRST');
      expect(book.previous('title')).to.equal('FIRST');
      expect(book.changed()).to.be.false;

      await Book.update({ title: 'external' }, { where: { id: book.id } });
      book.integer1 = 1;
      await book.save();
      expect((await book.reload()).title).to.equal('external');
    });

    it('keeps an update saved by an afterCreate hook clean without losing later edits', async () => {
      const { Book } = vars;
      const book = Book.build({ title: 'initial' });
      const unhook = Book.hooks.addListener('afterCreate', async instance => {
        await instance.update({ title: 'generated' }, { hooks: false });
        instance.set('integer1', 1);
      });

      try {
        await book.save();
      } finally {
        unhook();
      }

      expect(book.previous('title')).to.equal('generated');
      expect(book.changed()).to.deep.equal(['integer1']);

      await Book.update({ title: 'external' }, { where: { id: book.id } });
      await book.save();
      await book.reload();
      expect(book.title).to.equal('external');
      expect(book.integer1).to.equal(1);
    });

    if (sequelize.dialect.supports.transactions) {
      it('persists an afterUpdate edit on the next sequential save in one transaction', async () => {
        const { Book } = vars;
        await sequelize.transaction(async transaction => {
          const book = await Book.create({ title: 'initial' }, { transaction });
          const unhook = Book.hooks.addListener('afterUpdate', instance => {
            instance.set('title', 'second');
          });

          try {
            book.title = 'first';
            await book.save({ transaction });
          } finally {
            unhook();
          }

          expect(book.previous('title')).to.equal('first');
          expect(book.changed('title')).to.be.true;
          await book.save({ transaction });
          expect((await book.reload({ transaction })).title).to.equal('second');
        });
      });
    }

    if (sequelize.dialect.supports.returnValues) {
      it('accepts clean returned fields and preserves excluded local edits', async () => {
        const { Book } = vars;
        const book = await Book.create({ title: 'old', integer1: 1, integer2: 2 });
        await Book.update({ integer1: 3 }, { where: { id: book.id } });
        book.integer2 = 4;
        book.title = 'new';

        await book.save({ fields: ['title'], returning: true });

        expect(book.integer1).to.equal(3);
        expect(book.integer2).to.equal(4);
        expect(book.changed()).to.deep.equal(['integer2']);
        expect(book.previous('integer1')).to.equal(3);

        // Setting the original value is a new edit after accepting the returned value.
        book.setDataValue('integer1', 1);
        expect(book.changed('integer1')).to.be.true;
        await book.save({ fields: ['integer1'] });
        await book.reload();
        expect(book.integer1).to.equal(1);
        expect(book.integer2).to.equal(2);
      });

      for (const edit of [false, true]) {
        it(`uses the enclosing save's returned value as the baseline (edit: ${edit})`, async () => {
          const { Book } = vars;
          const book = await Book.create({ title: 'old', integer2: 0 });
          const unhook = Book.hooks.addListener('afterUpdate', async instance => {
            if (edit) {
              instance.set('title', 'second');
            }

            instance.set('integer2', 2);
            await instance.update({ integer1: 1 }, { hooks: false, returning: true });
          });

          try {
            await book.update({ title: sql.fn('upper', 'first') }, { returning: false });
          } finally {
            unhook();
          }

          expect(book.title).to.equal(edit ? 'second' : 'FIRST');
          expect(book.previous('title')).to.equal('FIRST');
          expect(book.changed('title')).to.equal(edit);
          expect(book.integer2).to.equal(2);
          expect(book.changed('integer2')).to.be.true;
        });
      }
    }

    for (const outerField of ['title', 'integer2']) {
      it(`keeps a nested title write clean when its afterUpdate hook throws (outer field: ${outerField})`, async () => {
        const { Book } = vars;
        const book = await Book.create({ title: 'old' });
        const unhook = Book.hooks.addListener('afterUpdate', async instance => {
          if (instance.get('title') === 'generated') {
            throw new Error('after write');
          }

          await expect(instance.update({ title: 'generated' })).to.be.rejectedWith('after write');
        });

        try {
          await book.update(outerField === 'title' ? { title: 'outer' } : { integer2: 1 });
        } finally {
          unhook();
        }

        expect(book.previous('title')).to.equal('generated');
        expect(book.changed('title')).to.be.false;

        await Book.update({ title: 'external' }, { where: { id: book.id } });
        book.integer1 = 1;
        await book.save();
        expect((await book.reload()).title).to.equal('external');
      });
    }

    for (const rollback of sequelize.dialect.supports.transactions ? [false, true] : [false]) {
      it(`tracks a nested write when afterQuery throws (rollback: ${rollback})`, async () => {
        const { Book } = vars;
        const book = await Book.create({ title: 'old' });
        const unhook = Book.hooks.addListener('afterUpdate', async instance => {
          const update = rollback
            ? sequelize.transaction(async transaction =>
                updateWithFailingAfterQuery(instance, transaction),
              )
            : updateWithFailingAfterQuery(instance);
          await expect(update).to.be.rejectedWith('after query');
        });

        try {
          await book.update({ title: 'outer' });
        } finally {
          unhook();
        }

        const stored = await Book.findByPk(book.id, { rejectOnEmpty: true });
        expect(stored.title).to.equal(rollback ? 'outer' : 'generated');
        expect(book.previous('title')).to.equal(stored.title);
        expect(book.changed('title')).to.equal(rollback);

        if (!rollback) {
          await stored.update({ title: 'external' });
          book.integer1 = 1;
          await book.save();
          expect((await book.reload()).title).to.equal('external');
        }
      });
    }

    it('keeps a parent clean when reloaded while saving an included child', async () => {
      const { Book, Page } = vars;
      const values = { title: 'initial', pages: [{ content: 'first page' }] };
      const book = Book.build(values, { include: [Page] });
      const unhook = Page.hooks.addListener('afterCreate', async () => {
        await Book.update({ title: 'updated' }, { where: { id: book.id } });
        await book.reload();
      });

      try {
        await book.save();
      } finally {
        unhook();
      }

      expect(book.title).to.equal('updated');
      expect(book.previous('title')).to.equal('updated');
      expect(book.changed()).to.be.false;
    });

    it('keeps the saved value for fields omitted by a partial reload', async () => {
      const { Book } = vars;
      const book = await Book.create({ title: 'old', integer1: 1 });
      const unhook = Book.hooks.addListener('afterUpdate', async instance => {
        await instance.reload({ attributes: ['integer1'] });
        instance.set('title', 'second');
      });

      try {
        await book.update({ title: 'first' });
      } finally {
        unhook();
      }

      expect(book.previous('title')).to.equal('first');
      expect(book.changed('title')).to.be.true;
      expect((await book.reload()).title).to.equal('first');
    });

    it('keeps fields excluded by a scoped reload clean after saving', async () => {
      const { Book } = vars;
      Book.addScope('withoutTitle', { attributes: { exclude: ['title'] } });
      const ScopedBook = Book.withScope('withoutTitle');
      const book = await ScopedBook.create({ title: 'old' });
      const unhook = ScopedBook.hooks.addListener('afterUpdate', async instance => {
        await instance.reload();
      });

      try {
        await book.update({ title: 'first' });
      } finally {
        unhook();
      }

      expect(book.title).to.be.undefined;
      expect(book.changed()).to.be.false;
      expect(book.previous('title')).to.be.undefined;
    });

    it('only updates fields in passed array', async () => {
      const date = new Date(1990, 1, 1);
      const originalPublishedAt = new Date(2000, 0, 1);

      const book = await vars.Book.create({
        title: 'foo',
        publishedAt: originalPublishedAt,
      });

      book.title = 'fizz';
      book.publishedAt = date;

      await book.save({ fields: ['title'] });

      const reloadedBook = await vars.Book.findByPk(book.id, { rejectOnEmpty: true });
      expect(reloadedBook.title).to.equal('fizz');
      expect(reloadedBook.publishedAt).to.equalTime(originalPublishedAt);
    });

    it('sets the timestamps on insert', async () => {
      const { Book, clock } = vars;

      const now = new Date();
      now.setMilliseconds(0);

      const book = Book.build({});

      clock.tick(1000);
      await book.save();

      expect(book).have.property('updatedAt').afterTime(now);
    });

    it('sets the timestamps on update', async () => {
      const { Book, clock } = vars;

      const now = new Date();
      now.setMilliseconds(0);

      const user = await Book.create({});
      const firstUpdatedAt = user.updatedAt;

      user.title = 'title';

      clock.tick(1000);
      await user.save();

      expect(user).have.property('updatedAt').afterTime(firstUpdatedAt);
    });

    it('does not update timestamps if nothing changed', async () => {
      const book = await vars.Book.create({ title: 'title' });
      const updatedAt = book.updatedAt;

      vars.clock.tick(2000);
      const newlySavedUser = await book.save();

      expect(newlySavedUser.updatedAt).to.equalTime(updatedAt);
    });

    it('does not run a query when updating an empty list of fields', async () => {
      const book = await vars.Book.create({ title: 'title' });
      const updatedAt = book.updatedAt;

      book.title = 'new title';
      vars.clock.tick(2000);
      const logging = sinon.spy();
      await book.save({ fields: [], logging });

      expect(logging).not.to.have.been.called;
      const reloadedBook = await vars.Book.findByPk(book.id, { rejectOnEmpty: true });
      expect(reloadedBook.title).to.equal('title');
      expect(reloadedBook.updatedAt).to.equalTime(updatedAt);
    });

    it('does not update timestamps when option "silent=true" is used', async () => {
      const book = await vars.Book.create({ title: 'title 1' });
      const updatedAt = book.updatedAt;

      vars.clock.tick(1000);

      book.title = 'title 2';
      await book.save({
        silent: true,
      });

      expect(book.updatedAt).to.equalTime(updatedAt);
    });

    it('updates with function and column value', async () => {
      const book = await vars.Book.create({
        integer1: 42,
      });

      // @ts-expect-error -- TODO: forbid this, but allow doing it via instance.update()
      book.integer2 = sql.attribute('integer1');

      // @ts-expect-error -- TODO: forbid this, but allow doing it via instance.update()
      book.title = sql.fn('upper', 'sequelize');

      await book.save();
      const refreshedBook = await vars.Book.findByPk(book.id, { rejectOnEmpty: true });
      expect(refreshedBook.title).to.equal('SEQUELIZE');
      expect(refreshedBook.integer2).to.equal(42);
    });

    it('validates saved attributes', async () => {
      const error = await expect(
        vars.Book.build({ validateCustom: 'aaaaaaaaaaaaaaaaaaaaaaaaaa' }).save(),
      ).to.be.rejectedWith(ValidationError);
      assert(error instanceof ValidationError);
      expect(error.get('validateCustom')).to.exist;
      expect(error.get('validateCustom')).to.be.instanceof(Array);
      expect(error.get('validateCustom')[0]).to.exist;
      expect(error.get('validateCustom')[0].message).to.equal('Length failed.');
    });

    it('does not validate non-saved attributes', async () => {
      await vars.Book.build({
        // @ts-expect-error -- invalid value, but not saved so not validated
        validateTest: 'cake',
        validateCustom: '1',
      }).save({
        fields: ['validateCustom'],
      });
    });

    it('supports nullish values', async () => {
      const user = await vars.Book.build({ integer1: 0 }).save({ fields: ['integer1'] });

      expect(user.integer1).to.equal(0);
    });

    it('does not lose eagerly-loaded associations', async () => {
      const { Book, Page } = vars;

      const book = await Book.create({ title: 'title', integer1: 1 });

      await Promise.all([
        Page.create({ bookId: book.id, content: 'page 1' }),
        Page.create({ bookId: book.id, content: 'page 2' }),
      ]);

      const book1 = await Book.findOne({
        where: { id: book.id },
        include: ['pages'],
        rejectOnEmpty: true,
      });

      expect(book1.title).to.equal('title');
      expect(book1.pages).to.exist;
      expect(book1.pages!.length).to.equal(2);

      book1.integer1! += 1;

      await book1.save();

      expect(book1.title).to.equal('title');
      expect(book1.integer1).to.equal(2);
      expect(book1.pages).to.exist;
      expect(book1.pages!.length).to.equal(2);
    });

    describe('hooks', () => {
      it('should update attributes added in hooks when default fields are used', async () => {
        const { Book } = vars;

        const unhook = Book.hooks.addListener('beforeUpdate', instance => {
          instance.set('title', 'B');
        });

        try {
          const book0 = await Book.create({
            title: 'A',
            integer1: 1,
          });

          await book0
            .set({
              integer1: 2,
            })
            .save();

          const book = await Book.findOne({ rejectOnEmpty: true });
          expect(book.get('title')).to.equal('B');
          expect(book.get('integer1')).to.equal(2);
        } finally {
          unhook();
        }
      });

      it('should update attributes changed in hooks when default fields are used', async () => {
        const { Book } = vars;

        const unhook = Book.hooks.addListener('beforeUpdate', instance => {
          instance.set('title', 'C');
        });

        try {
          const book0 = await Book.create({
            title: 'A',
            integer1: 1,
          });

          await book0
            .set({
              title: 'B',
              integer1: 2,
            })
            .save();

          const book = await Book.findOne({ rejectOnEmpty: true });
          expect(book.get('title')).to.equal('C');
          expect(book.get('integer1')).to.equal(2);
        } finally {
          unhook();
        }
      });

      it('validates attributes changed in hooks', async () => {
        const { Book } = vars;

        // validateTest
        const unhook = Book.hooks.addListener('beforeUpdate', instance => {
          instance.set('validateTest', 'B');
        });

        try {
          const book0 = await Book.create({
            validateTest: 1,
          });

          await expect(
            book0
              .set({
                title: 'new title',
              })
              .save(),
          ).to.be.rejectedWith(ValidationError);

          const book = await Book.findOne({ rejectOnEmpty: true });
          expect(book.get('validateTest')).to.equal(1);
        } finally {
          unhook();
        }
      });
    });
  });

  context('test-specific models', () => {
    for (const conflict of [false, true]) {
      it(`tracks the version after a nested afterQuery error (lock conflict: ${conflict})`, async () => {
        const Item = sequelize.define('Item', { title: DataTypes.STRING }, { version: true });
        await Item.sync({ force: true });
        const item = await Item.create({ title: 'old' });
        const unhook = Item.hooks.addListener('afterUpdate', async instance => {
          if (conflict) {
            const other = await Item.findByPk(item.get('id'), { rejectOnEmpty: true });
            await other.update({ title: 'external' }, { hooks: false });
          }

          await expect(updateWithFailingAfterQuery(instance)).to.be.rejectedWith('after query');
        });

        try {
          await item.update({ title: 'outer' });
        } finally {
          unhook();
        }

        expect(item.get('version')).to.equal(conflict ? 1 : 2);
        expect(item.previous('title')).to.equal(conflict ? 'outer' : 'generated');
        expect(item.changed('title')).to.equal(conflict);
        expect((await item.reload()).get('title')).to.equal(conflict ? 'external' : 'generated');
      });
    }

    for (const returning of sequelize.dialect.supports.returnValues ? [false, true] : [false]) {
      it(`keeps in-place date and buffer edits in afterUpdate (returning: ${returning})`, async () => {
        const Item = sequelize.define('Item', { date: DataTypes.DATE, body: DataTypes.BLOB });
        await Item.sync({ force: true });
        const item = await Item.create({ date: new Date('2000-01-01'), body: Buffer.from('abc') });
        const unhook = Item.hooks.addListener('afterUpdate', instance => {
          instance.getDataValue('date').setUTCFullYear(2002);
          instance.getDataValue('body')[0] = 120;
          instance.changed('date', true);
          instance.changed('body', true);
        });

        try {
          await item.update(
            { date: new Date('2001-01-01'), body: Buffer.from('def') },
            { returning },
          );
        } finally {
          unhook();
        }

        expect(item.previous('date')).to.equalTime(new Date('2001-01-01'));
        expect(item.previous('body')).to.deep.equal(Buffer.from('def'));
        expect(item.changed()).to.have.members(['date', 'body']);
        await item.save();
        await item.reload();
        expect(item.get('date')).to.equalTime(new Date('2002-01-01'));
        expect(item.get('body')).to.deep.equal(Buffer.from('xef'));
      });
    }

    it('protects written values without reading unrelated fields in get()', async () => {
      const Item = sequelize.define('Item', { body: DataTypes.BLOB, title: DataTypes.STRING });
      await Item.sync({ force: true });
      const item = await Item.create({ body: Buffer.from('abc'), title: 'old' });
      const read = sinon.spy(() => 'old');
      const unhook = Item.hooks.addListener('afterUpdate', instance => {
        Object.defineProperty(instance.dataValues, 'title', { enumerable: true, get: read });
        instance.get().body[0] = 120;
        instance.changed('body', true);
      });

      try {
        await item.update({ body: Buffer.from('def') }, { returning: false });
      } finally {
        unhook();
      }

      expect(read.callCount).to.equal(0);
      expect(item.previous('body')).to.deep.equal(Buffer.from('def'));
      expect(item.changed('body')).to.be.true;
    });

    it('keeps a marked edit to an aliased buffer after reading it again', async () => {
      const Item = sequelize.define('Item', { body: DataTypes.BLOB });
      await Item.sync({ force: true });
      const item = await Item.create({ body: Buffer.from('abc') });
      item.set('body', Buffer.from('def'));
      const body = item.getDataValue('body');
      const unhook = Item.hooks.addListener('afterUpdate', instance => {
        body[0] = 120;
        expect(instance.getDataValue('body')).to.equal(body);
        instance.changed('body', true);
      });

      try {
        await item.save({ returning: false });
      } finally {
        unhook();
      }

      expect(item.changed('body')).to.be.true;
      await item.save();
      expect((await item.reload()).get('body')).to.deep.equal(Buffer.from('xef'));
    });

    if (sequelize.dialect.supports.dataTypes.ARRAY) {
      it('keeps an in-place array edit made while inserting', async () => {
        const Item = sequelize.define('Item', { numbers: DataTypes.ARRAY(DataTypes.INTEGER) });
        await Item.sync({ force: true });
        const item = Item.build({ numbers: [1] });
        const unhook = sequelize.hooks.addListener('beforeQuery', options => {
          if (options.instance === item) {
            item.getDataValue('numbers').push(2);
            item.changed('numbers', true);
          }
        });

        try {
          await item.save();
        } finally {
          unhook();
        }

        const stored = await Item.findOne({ rejectOnEmpty: true });
        expect(stored.get('numbers')).to.deep.equal([1]);
        expect(item.get('numbers')).to.deep.equal([1, 2]);
        expect(item.previous('numbers')).to.deep.equal([1]);
        expect(item.changed('numbers')).to.be.true;

        await item.save();
        expect((await stored.reload()).get('numbers')).to.deep.equal([1, 2]);
      });
    }

    if (sequelize.dialect.supports.dataTypes.HSTORE) {
      it('isolates returned HSTORE values from in-place edits in afterUpdate', async () => {
        const Item = sequelize.define('Item', { meta: DataTypes.HSTORE });
        await Item.sync({ force: true });
        const item = await Item.create({ meta: { key: 'old' } });
        const unhook = Item.hooks.addListener('afterUpdate', instance => {
          instance.getDataValue('meta').key = 'second';
          instance.changed('meta', true);
        });

        try {
          await item.update({ meta: { key: 'first' } }, { returning: true });
        } finally {
          unhook();
        }

        expect(item.previous('meta')).to.deep.equal({ key: 'first' });
        expect(item.changed('meta')).to.be.true;
        await item.save();
        expect((await item.reload()).get('meta')).to.deep.equal({ key: 'second' });
      });
    }

    if (sequelize.dialect.supports.dataTypes.JSON) {
      it('does not traverse JSON excluded from a partial save', async () => {
        const Article = sequelize.define('Article', {
          title: DataTypes.STRING,
          meta: DataTypes.JSON,
        });
        await Article.sync({ force: true });
        const article = await Article.create({ title: 'old', meta: { key: 1 } });
        const read = sinon.spy(() => 1);
        Object.defineProperty(article.getDataValue('meta'), 'key', { enumerable: true, get: read });

        article.set('title', 'new');
        await article.save({ fields: ['title'], returning: false });

        expect(read.callCount).to.equal(0);
        expect((await article.reload()).get('title')).to.equal('new');
      });

      it('does not traverse written JSON when an afterUpdate hook only reads it', async () => {
        const Article = sequelize.define('Article', { meta: DataTypes.JSON });
        await Article.sync({ force: true });
        const article = await Article.create({ meta: { key: 0 } });
        article.set('meta', { key: 1 });
        const meta = article.getDataValue('meta');
        const read = sinon.spy(() => 1);
        Object.defineProperty(meta, 'key', { enumerable: true, get: read });
        Object.defineProperty(meta, 'toJSON', { value: () => ({ key: 1 }) });

        const unhook = Article.hooks.addListener('afterUpdate', instance => {
          expect(instance.get('meta')).to.equal(meta);
        });

        try {
          await article.save({ returning: false });
        } finally {
          unhook();
        }

        expect(read.callCount).to.equal(0);
        expect(article.changed()).to.be.false;
        expect((await article.reload()).get('meta')).to.deep.equal({ key: 1 });
      });

      it('preserves an explicit dirty mark made through an earlier reference', async () => {
        const Article = sequelize.define('Article', { meta: DataTypes.JSON });
        await Article.sync({ force: true });
        const article = await Article.create({ meta: { key: 0 } });
        article.set('meta', { key: 1 });
        const meta = article.getDataValue('meta');
        const unhook = Article.hooks.addListener('afterUpdate', instance => {
          meta.key = 2;
          instance.changed('meta', true);
        });

        try {
          await article.save({ returning: false });
        } finally {
          unhook();
        }

        expect(article.changed('meta')).to.be.true;
        // Direct edits through a pre-existing alias retain the usual shallow reference.
        expect(article.previous('meta')).to.equal(meta);
        expect((await Article.findOne({ rejectOnEmpty: true })).get('meta')).to.deep.equal({
          key: 1,
        });
        await article.save();
        expect((await article.reload()).get('meta')).to.deep.equal({ key: 2 });
      });

      it('does not overwrite a later database update after reverting an object assignment', async () => {
        const Article = sequelize.define('Article', {
          meta: DataTypes.JSON,
          title: DataTypes.STRING,
        });
        await Article.sync({ force: true });
        const article = await Article.create({ meta: { key: 0 } });
        const unhook = Article.hooks.addListener('afterUpdate', instance => {
          const original = instance.getDataValue('meta');
          instance.changed('meta', true);
          instance.changed('meta', false);
          instance.set('meta', null);
          instance.set('meta', original);
        });

        try {
          await article.update({ meta: { key: 1 } }, { returning: false });
        } finally {
          unhook();
        }

        expect(article.changed()).to.be.false;
        await Article.update({ meta: { key: 42 } }, { where: { id: article.get('id') } });
        article.set('title', 'other');
        await article.save();
        expect((await article.reload()).get('meta')).to.deep.equal({ key: 42 });
      });

      it('allows an explicit dirty mark to be cleared during a save', async () => {
        const Article = sequelize.define('Article', { meta: DataTypes.JSON });
        await Article.sync({ force: true });
        const article = await Article.create({ meta: { key: 0 } });
        const unhook = Article.hooks.addListener('afterUpdate', instance => {
          instance.changed('meta', true);
          instance.changed('meta', false);
        });

        try {
          await article.update({ meta: { key: 1 } }, { returning: false });
        } finally {
          unhook();
        }

        expect(article.changed()).to.be.false;
        expect(article.previous('meta')).to.deep.equal({ key: 1 });
      });

      if (sequelize.dialect.supports.returnValues) {
        it('uses the returned JSON as the baseline after an explicit in-place edit', async () => {
          const Article = sequelize.define('Article', {
            meta: { type: DataTypes.JSON, columnName: 'article_meta' },
          });
          await Article.sync({ force: true });
          const article = await Article.create({ meta: { key: 0 } });
          article.set('meta', { key: 1 });
          const meta = article.getDataValue('meta');
          const unhook = sequelize.hooks.addListener('beforeQuery', options => {
            if (options.instance === article) {
              meta.key = 2;
              article.changed('meta', true);
            }
          });

          try {
            await article.save({ returning: true });
          } finally {
            unhook();
          }

          expect(article.previous('meta')).to.deep.equal({ key: 1 });
          expect(article.changed('meta')).to.be.true;
          await article.save();
          expect((await article.reload()).get('meta')).to.deep.equal({ key: 2 });
        });
      }

      it('keeps a nested JSON edit made while saving', async () => {
        const Article = sequelize.define('Article', { meta: DataTypes.JSON });
        await Article.sync({ force: true });

        const article = Article.build({ meta: { key: 1 } });
        const unhook = sequelize.hooks.addListener('beforeQuery', options => {
          if (options.instance === article) {
            article.set('meta.key', 2);
          }
        });

        try {
          await article.save();
        } finally {
          unhook();
        }

        const stored = await Article.findOne({ rejectOnEmpty: true });
        expect(stored.get('meta')).to.deep.equal({ key: 1 });
        expect(article.get('meta')).to.deep.equal({ key: 2 });
        expect(article.previous('meta')).to.deep.equal({ key: 1 });
        expect(article.changed('meta')).to.be.true;

        await article.save();
        expect((await stored.reload()).get('meta')).to.deep.equal({ key: 2 });
      });
    }

    if (sequelize.dialect.supports.transactions) {
      it('supports transactions', async () => {
        const transactionSequelize =
          await createSingleTransactionalTestSequelizeInstance(sequelize);
        const User = transactionSequelize.define('User', { username: DataTypes.STRING });
        await User.sync({ force: true });
        const transaction = await transactionSequelize.startUnmanagedTransaction();
        try {
          await User.build({ username: 'foo' }).save({ transaction });
          const count1 = await User.count();
          const count2 = await User.count({ transaction });
          expect(count1).to.equal(0);
          expect(count2).to.equal(1);
        } finally {
          await transaction.rollback();
        }
      });
    }

    it('is disallowed if no primary key is present', async () => {
      const Foo = sequelize.define('Foo', {});
      await Foo.sync({ force: true });

      const instance = await Foo.build({}, { isNewRecord: false });
      await expect(instance.save()).to.be.rejectedWith(
        'You attempted to save an instance with no primary key',
      );
    });

    const excludedPrimaryKeyCases: Array<{
      title: string;
      options: ModelOptions;
      fields: string[];
    }> = [
      { title: 'the list of fields is empty', options: { timestamps: false }, fields: [] },
      {
        title: 'only the version is saved',
        options: { timestamps: false, version: true },
        fields: [],
      },
      { title: 'only the timestamps are saved', options: { timestamps: true }, fields: [] },
      {
        title: 'only another attribute is saved',
        options: { timestamps: false },
        fields: ['name'],
      },
    ];

    for (const { title, options, fields } of excludedPrimaryKeyCases) {
      it(`generates the primary key of a new record if ${title}`, async () => {
        const User = sequelize.define('User', { name: DataTypes.STRING }, options);
        await User.sync({ force: true });

        const user = User.build({ id: 500, name: 'name' });
        await user.save({ fields });

        expect(user.get('id')).to.be.a('number').and.not.equal(500);
        expect(user.changed('id')).to.equal(false);

        const users = await User.findAll();
        expect(users).to.have.length(1);
        expect(users[0].get('id')).to.equal(user.get('id'));
        expect(users[0].get('name')).to.equal(fields.includes('name') ? 'name' : null);
        if (options.version) {
          expect(user.get('version')).to.equal(0);
          expect(users[0].get('version')).to.equal(0);
        }
      });
    }

    it('should not throw ER_EMPTY_QUERY if changed only virtual fields', async () => {
      const User = sequelize.define(
        `User`,
        {
          name: DataTypes.STRING,
          bio: {
            type: DataTypes.VIRTUAL,
            get: () => 'swag',
          },
        },
        {
          timestamps: false,
        },
      );

      await User.sync({ force: true });

      // TODO: attempting to set a value on a virtual attribute that does not have a setter should throw
      //  the test can remain, but add a setter that does nothing
      const user = await User.create({ name: 'John', bio: 'swag 1' });
      await user.update({ bio: 'swag 2' });
    });

    it(`doesn't update the updatedAt attribute if timestamps attributes are disabled`, async () => {
      @Table({
        timestamps: false,
      })
      class User extends Model<InferAttributes<User>> {
        declare id: number;

        @Attribute(DataTypes.DATE)
        declare updatedAt: Date | null;
      }

      sequelize.addModels([User]);

      await User.sync();
      const johnDoe = await User.create({ id: 1 });

      // TODO: nullable attributes should always be set to null - https://github.com/sequelize/sequelize/issues/14671
      expect(johnDoe.updatedAt).to.beNullish();
    });

    it('still updates createdAt if updatedAt is disabled', async () => {
      @Table({
        updatedAt: false,
      })
      class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
        declare createdAt: CreationOptional<Date>;
      }

      sequelize.addModels([User]);

      await User.sync();

      const johnDoe = await User.create({});

      expect(johnDoe).to.not.have.property('updatedAt');
      expect(johnDoe.createdAt).to.notBeNullish();
    });

    it('still updates updatedAt if createdAt is disabled', async () => {
      @Table({
        createdAt: false,
      })
      class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
        declare updatedAt: CreationOptional<Date>;
      }

      sequelize.addModels([User]);

      await User.sync();

      const johnDoe = await User.create({});
      expect(johnDoe).to.not.have.property('createdAt');
      expect(johnDoe.updatedAt).to.notBeNullish();
    });

    it('should map the correct fields when saving instance (#10589)', async () => {
      class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
        @ColumnName('id2')
        @Attribute(DataTypes.INTEGER)
        declare id: number;

        @ColumnName('id3')
        @Attribute(DataTypes.INTEGER)
        declare id2: number;

        @ColumnName('id')
        @Attribute(DataTypes.INTEGER)
        @PrimaryKey
        declare id3: number;
      }

      sequelize.addModels([User]);
      await sequelize.sync({ force: true });
      await User.create({ id3: 94, id: 87, id2: 943 });
      const user = await User.findByPk(94, { rejectOnEmpty: true });

      await user.set('id2', 8877);
      await user.save();

      expect((await User.findByPk(94, { rejectOnEmpty: true })).id2).to.equal(8877);
    });
  });
});
