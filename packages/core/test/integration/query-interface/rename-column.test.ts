import type { QueryRawOptions } from '@sequelize/core';
import { DataTypes, QueryTypes } from '@sequelize/core';
import { expect } from 'chai';
import { createSingleTestSequelizeInstance, getTestDialect, sequelize } from '../support.js';

const queryInterface = sequelize.queryInterface;

describe('QueryInterface#renameColumn', () => {
  if (getTestDialect() !== 'sqlite3') {
    return;
  }

  it('keeps the rows of tables that reference the table', async () => {
    await createAuthorTables();

    await queryInterface.renameColumn('authors', 'name', 'fullName');

    await expectReferencingRowsToBeKept();
  });

  it('keeps the rows of tables that reference the table in a transaction', async () => {
    await createAuthorTables();

    await sequelize.transaction(async transaction => {
      await queryInterface.renameColumn('authors', 'name', 'fullName', { transaction });

      await expectReferencingRowsToBeKept({ transaction });
    });
  });

  it('keeps the indexes of the table', async () => {
    await createAuthorTables();
    await queryInterface.addIndex('authors', ['email'], { name: 'authors_email', unique: true });
    await queryInterface.addIndex('authors', ['country', 'name'], { name: 'authors_country_name' });

    await queryInterface.renameColumn('authors', 'name', 'fullName');

    const indexes = await queryInterface.showIndex('authors');
    expect(
      indexes.map(({ name, unique, fields }) => ({
        name,
        unique,
        fields: fields.map(field => field.attribute),
      })),
    ).to.deep.equal([
      { name: 'authors_email', unique: true, fields: ['email'] },
      { name: 'authors_country_name', unique: false, fields: ['country', 'fullName'] },
    ]);
  });

  it('keeps the constraints of the table', async () => {
    await createAuthorTables();
    await queryInterface.addConstraint('authors', {
      name: 'authors_country_email',
      type: 'UNIQUE',
      fields: ['country', 'email'],
    });
    const constraints = await queryInterface.showConstraints('authors');

    await queryInterface.renameColumn('authors', 'name', 'fullName');

    expect(await queryInterface.showConstraints('authors')).to.deep.equal(constraints);
  });

  it('renames a column that is referenced by other tables', async () => {
    await createAuthorTables();

    await queryInterface.renameColumn('authors', 'id', 'authorId');

    const [foreignKey] = await queryInterface.showConstraints('books', {
      constraintType: 'FOREIGN KEY',
    });
    expect(foreignKey.referencedColumnNames).to.deep.equal(['authorId']);
    await expectReferencingRowsToBeKept();
  });

  it('keeps the foreign key of a renamed column when the table is recreated later', async () => {
    await createAuthorTables();

    await queryInterface.renameColumn('books', 'authorId', 'writerId');
    await queryInterface.changeColumn('books', 'title', { type: DataTypes.TEXT });

    const [foreignKey, ...otherForeignKeys] = await queryInterface.showConstraints('books', {
      constraintType: 'FOREIGN KEY',
    });
    expect(otherForeignKeys).to.be.empty;
    expect(foreignKey).to.include({ referencedTableName: 'authors', deleteAction: 'CASCADE' });
    expect(foreignKey.columnNames).to.deep.equal(['writerId']);
    expect(foreignKey.referencedColumnNames).to.deep.equal(['id']);
  });

  it('keeps the values of a column with an integer name when the table is recreated later', async () => {
    await createAuthorTables();

    await queryInterface.renameColumn('authors', 'name', '2025');
    await queryInterface.addConstraint('authors', { type: 'UNIQUE', fields: ['email'] });

    expect(await queryInterface.select(null, 'authors', {})).to.deep.equal([
      { id: 1, 2025: 'Jane Austen', email: 'jane@example.com', country: 'GB' },
    ]);
  });

  it('keeps a column name with a double quote when the table is recreated later', async () => {
    await createAuthorTables();

    await queryInterface.renameColumn('authors', 'name', 'full"name');
    await queryInterface.addConstraint('authors', {
      name: 'authors_email',
      type: 'UNIQUE',
      fields: ['email'],
    });
    await queryInterface.removeConstraint('authors', 'authors_email');

    expect(await queryInterface.select(null, 'authors', {})).to.deep.equal([
      { id: 1, 'full"name': 'Jane Austen', email: 'jane@example.com', country: 'GB' },
    ]);
  });

  it('keeps the foreign key of a renamed column when the SQL of the table has quotes and dashes in other places', async () => {
    await createAuthorTables();
    await sequelize.query(
      "CREATE TABLE `reviews` (`id` INTEGER PRIMARY KEY /* the review's id */, [review--code] TEXT, `authorId` INTEGER REFERENCES `authors` (`id`) ON DELETE CASCADE, `status` TEXT DEFAULT 'pending')",
    );

    await queryInterface.renameColumn('reviews', 'authorId', 'writerId');

    const constraints = await queryInterface.showConstraints('reviews', {
      constraintType: 'FOREIGN KEY',
    });
    expect(constraints.map(constraint => constraint.columnNames)).to.deep.equal([['writerId']]);
  });

  it('keeps a foreign key when its table and columns are renamed and the table is recreated later', async () => {
    await createAuthorTables();

    await queryInterface.renameTable('authors', 'writers');
    await queryInterface.renameColumn('writers', 'id', 'writer_id');
    await queryInterface.renameColumn('books', 'authorId', 'writer_id');
    await queryInterface.changeColumn('books', 'title', { type: DataTypes.TEXT });

    expect(await getForeignKeys('books')).to.deep.equal([
      { from: 'writer_id', table: 'writers', to: 'writer_id', on_delete: 'CASCADE' },
    ]);
  });

  it('keeps the foreign keys of a table created with double quotes when the table is recreated later', async () => {
    await createAuthorTables();
    await sequelize.query(
      `CREATE TABLE "reviews" ("section" TEXT DEFAULT 'REFERENCES', "status" TEXT, "authorId" INTEGER REFERENCES "authors"("id") ON DELETE CASCADE NOT NULL, "editorId" INTEGER REFERENCES authors)`,
    );

    await queryInterface.renameColumn('reviews', 'status', 'state');
    await queryInterface.changeColumn('reviews', 'state', { type: DataTypes.STRING });

    expect(await getForeignKeys('reviews')).to.deep.equal([
      { from: 'editorId', table: 'authors', to: 'id', on_delete: 'NO ACTION' },
      { from: 'authorId', table: 'authors', to: 'id', on_delete: 'CASCADE' },
    ]);
  });

  it('keeps a composite foreign key, and refuses to recreate the table later', async () => {
    await sequelize.query(
      'CREATE TABLE "editions" ("year" INTEGER UNIQUE, "isbn" INTEGER UNIQUE, PRIMARY KEY ("isbn", "year"))',
    );
    await sequelize.query(
      'CREATE TABLE "reviews" ("status" TEXT, "isbn" INTEGER, "year" INTEGER, foreign key ("isbn", "year") references "editions" on delete cascade)',
    );
    const foreignKeys = await getForeignKeys('reviews');

    await queryInterface.renameColumn('reviews', 'status', 'state');

    await expectTableNotToBeRecreated('reviews');
    expect(await getForeignKeys('reviews')).to.deep.equal(foreignKeys);
  });

  it('keeps a generated column with a foreign key, and refuses to recreate the table later', async () => {
    await createAuthorTables();
    await sequelize.query(
      'CREATE TABLE "reviews" ("status" TEXT, "authorId" INTEGER, "editorId" INTEGER GENERATED ALWAYS AS ("authorId") STORED REFERENCES "authors"("id"))',
    );

    await queryInterface.renameColumn('reviews', 'status', 'state');

    await expectTableNotToBeRecreated('reviews');
    expect(await getForeignKeys('reviews')).to.deep.equal([
      { from: 'editorId', table: 'authors', to: 'id', on_delete: 'NO ACTION' },
    ]);
  });

  it('keeps two foreign keys of the same column, and refuses to recreate the table later', async () => {
    await createAuthorTables();
    await sequelize.query(
      'CREATE TABLE `reviews` (`status` TEXT, `authorId` INTEGER REFERENCES `books` (`id`) ON DELETE CASCADE REFERENCES `authors` (`id`))',
    );
    const foreignKeys = await getForeignKeys('reviews');

    await queryInterface.renameColumn('reviews', 'status', 'state');
    const { authorId } = await queryInterface.describeTable('reviews');

    expect(authorId).to.deep.include({
      references: { table: 'authors', key: 'id' },
      onDelete: '',
    });

    await expectTableNotToBeRecreated('reviews');
    expect(await getForeignKeys('reviews')).to.deep.equal(foreignKeys);
    await queryInterface.removeColumn('reviews', 'authorId');
    expect(await getForeignKeys('reviews')).to.deep.equal([]);
  });

  it('keeps two foreign keys of the same column with different actions, and refuses to recreate the table later', async () => {
    await createAuthorTables();
    await sequelize.query(
      'CREATE TABLE `reviews` (`status` TEXT, `authorId` INTEGER REFERENCES `authors` (`id`) ON DELETE CASCADE REFERENCES `authors` (`id`) ON DELETE SET NULL)',
    );
    const foreignKeys = await getForeignKeys('reviews');

    await queryInterface.renameColumn('reviews', 'status', 'state');

    await expectTableNotToBeRecreated('reviews');
    expect(await getForeignKeys('reviews')).to.deep.equal(foreignKeys);
  });

  it('keeps a foreign key without a known target column, and refuses to recreate the table later', async () => {
    await sequelize.query(
      'CREATE TABLE `reviews` (`status` TEXT, `authorId` INTEGER references authors on delete cascade)',
    );
    const foreignKeys = await getForeignKeys('reviews');

    await queryInterface.renameColumn('reviews', 'status', 'state');
    const { authorId } = await queryInterface.describeTable('reviews');

    expect(authorId).not.to.have.property('references');

    await expectTableNotToBeRecreated('reviews');
    expect(await getForeignKeys('reviews')).to.deep.equal(foreignKeys);
  });

  it('keeps the rows of tables that reference the table when the table is synced later', async () => {
    await createAuthorTables();
    await createNotesTable();

    await queryInterface.renameColumn('books', 'authorId', 'writerId');
    await defineBook('writerId').sync({ alter: true });

    await expectNotesToBeKept();
    expect(await getForeignKeys('books')).to.deep.equal([
      { from: 'writerId', table: 'authors', to: 'id', on_delete: 'CASCADE' },
    ]);
  });

  it('keeps the rows of tables that reference the table when a table with a named foreign key is synced later', async () => {
    await createAuthorTables();
    await queryInterface.addColumn('books', 'editorId', { type: DataTypes.INTEGER });
    await queryInterface.addConstraint('books', {
      name: 'books_editor',
      type: 'FOREIGN KEY',
      fields: ['editorId'],
      references: { table: 'authors', field: 'id' },
      onDelete: 'CASCADE',
    });
    await createNotesTable();

    await queryInterface.renameColumn('books', 'editorId', 'reviewerId');
    await defineBook('reviewerId').sync({ alter: true });

    await expectNotesToBeKept();
  });

  it('uses the foreign key actions of the model when the table is synced later', async () => {
    await createAuthorTables();
    await queryInterface.addColumn('letters', 'editorId', { type: DataTypes.INTEGER });
    await queryInterface.addConstraint('letters', {
      name: 'letters_editor',
      type: 'FOREIGN KEY',
      fields: ['editorId'],
      references: { table: 'authors', field: 'id' },
      onDelete: 'CASCADE',
    });
    const Letter = sequelize.define(
      'Letter',
      {
        reviewerId: { type: DataTypes.INTEGER, references: { table: 'authors', key: 'id' } },
      },
      { tableName: 'letters', timestamps: false },
    );

    await queryInterface.renameColumn('letters', 'editorId', 'reviewerId');
    await Letter.sync({ alter: true });

    expect(await getForeignKeys('letters')).to.deep.equal([
      { from: 'reviewerId', table: 'authors', to: 'id', on_delete: 'NO ACTION' },
    ]);
  });

  it('recreates a table later if two foreign keys of a column have the same target', async () => {
    await createAuthorTables();
    await queryInterface.addConstraint('books', {
      name: 'books_author',
      type: 'FOREIGN KEY',
      fields: ['authorId'],
      references: { table: 'Authors', field: 'ID' },
    });

    await queryInterface.renameColumn('books', 'title', 'name');
    await queryInterface.removeColumn('books', 'name');

    expect(await getForeignKeys('books')).to.deep.equal([
      { from: 'authorId', table: 'Authors', to: 'ID', on_delete: 'CASCADE' },
    ]);
  });

  it('removes a foreign key of columns that were renamed to names with spaces and backticks', async () => {
    await createAuthorTables();
    await queryInterface.addColumn('letters', 'editorId', { type: DataTypes.INTEGER });
    await queryInterface.addConstraint('letters', {
      name: 'letters_editor',
      type: 'FOREIGN KEY',
      fields: ['editorId'],
      references: { table: 'authors', field: 'id' },
    });

    await queryInterface.renameColumn('letters', 'editorId', 'the editor`s id');
    await queryInterface.renameColumn('authors', 'id', 'the author`s id');
    const constraints = await queryInterface.showConstraints('letters');
    await queryInterface.removeConstraint('letters', 'letters_editor');

    expect(
      constraints.map(({ columnNames, referencedColumnNames }) => ({
        columnNames,
        referencedColumnNames,
      })),
    ).to.deep.equal([
      { columnNames: ['id'], referencedColumnNames: undefined },
      { columnNames: ['authorId'], referencedColumnNames: ['the author`s id'] },
      { columnNames: ['the editor`s id'], referencedColumnNames: ['the author`s id'] },
    ]);
    expect(await getForeignKeys('letters')).to.deep.equal([
      { from: 'authorId', table: 'authors', to: 'the author`s id', on_delete: 'SET NULL' },
    ]);
  });

  it('shows the constraints of columns that were renamed to names with keywords', async () => {
    await createAuthorTables();
    await sequelize.query(
      'CREATE TABLE `reviews` (`id` INTEGER PRIMARY KEY, `authorId` INTEGER, CONSTRAINT `reviews_author` FOREIGN KEY (`authorId`/*writer*/) REFERENCES `authors` (`id`))',
    );

    await queryInterface.renameColumn('reviews', 'id', 'REFERENCES');
    await queryInterface.renameColumn('reviews', 'authorId', 'ON DELETE CASCADE');
    const constraints = await queryInterface.showConstraints('reviews');

    expect(
      constraints.map(({ constraintType, columnNames, deleteAction }) => ({
        constraintType,
        columnNames,
        deleteAction,
      })),
    ).to.deep.equal([
      { constraintType: 'PRIMARY KEY', columnNames: ['REFERENCES'], deleteAction: undefined },
      { constraintType: 'FOREIGN KEY', columnNames: ['ON DELETE CASCADE'], deleteAction: '' },
    ]);
  });

  it('removes a constraint of a column that was renamed to a name with parentheses', async () => {
    await createAuthorTables();
    await queryInterface.addConstraint('authors', {
      name: 'authors_name_country',
      type: 'UNIQUE',
      fields: ['name', 'country'],
    });

    await queryInterface.renameColumn('authors', 'country', 'country (ISO)');
    await queryInterface.removeConstraint('authors', 'authors_name_country');
    await queryInterface.bulkInsert('authors', [
      { id: 2, name: 'Jane Austen', 'country (ISO)': 'GB' },
    ]);

    expect(await queryInterface.select(null, 'authors', {})).to.have.length(2);
  });

  it('does not use the actions of the old foreign key when a column gets another foreign key later', async () => {
    await createAuthorTables();
    await queryInterface.createTable('profiles', {
      authorId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        references: { table: 'authors', key: 'id' },
        onDelete: 'CASCADE',
      },
      text: DataTypes.STRING,
    });

    await queryInterface.renameColumn('profiles', 'text', 'bio');
    await queryInterface.changeColumn('profiles', 'authorId', {
      type: DataTypes.INTEGER,
      references: { table: 'Authors' },
    });
    const sameForeignKey = await getForeignKeys('profiles');
    await queryInterface.changeColumn('profiles', 'authorId', {
      type: DataTypes.INTEGER,
      references: { table: 'books', key: 'id' },
    });

    expect(sameForeignKey).to.deep.equal([
      { from: 'authorId', table: 'Authors', to: 'id', on_delete: 'CASCADE' },
    ]);
    expect(await getForeignKeys('profiles')).to.deep.equal([
      { from: 'authorId', table: 'books', to: 'id', on_delete: 'NO ACTION' },
    ]);
  });

  it('keeps a foreign key in a default schema when the table is recreated later', async () => {
    const { queryInterface: schemaQueryInterface } = createSingleTestSequelizeInstance({
      schema: 'library',
    });
    await schemaQueryInterface.createTable('authors', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
    });
    await schemaQueryInterface.createTable('books', {
      authorId: {
        type: DataTypes.INTEGER,
        references: { table: 'authors', key: 'id' },
        onDelete: 'CASCADE',
      },
      title: DataTypes.STRING,
    });

    await schemaQueryInterface.renameColumn('books', 'authorId', 'writerId');
    await schemaQueryInterface.changeColumn('books', 'title', { type: DataTypes.TEXT });
    const recreatedTable = await schemaQueryInterface.describeTable('books');
    await schemaQueryInterface.changeColumn('books', 'writerId', {
      type: DataTypes.INTEGER,
      references: { table: 'authors', key: 'id' },
    });

    const changedTable = await schemaQueryInterface.describeTable('books');

    const foreignKey = {
      references: { table: 'library.authors', key: 'id' },
      onDelete: 'CASCADE',
    };
    expect(recreatedTable.writerId).to.deep.include(foreignKey);
    expect(changedTable.writerId).to.deep.include(foreignKey);
  });

  it('finds the target column of a foreign key to a table outside of the default schema', async () => {
    const { queryInterface: schemaQueryInterface } = createSingleTestSequelizeInstance({
      schema: 'library',
    });
    await sequelize.query('CREATE TABLE `authors` (`code` INTEGER PRIMARY KEY)');
    await sequelize.query('CREATE TABLE `library.authors` (`id` INTEGER PRIMARY KEY)');
    await sequelize.query(
      'CREATE TABLE `library.books` (`authorId` INTEGER references authors, `title` TEXT)',
    );

    await schemaQueryInterface.renameColumn('books', 'title', 'name');
    const { authorId } = await schemaQueryInterface.describeTable('books');

    expect(authorId).to.deep.include({ references: { table: 'authors', key: 'code' } });
  });

  it('finds a foreign key that was added by another connection', async () => {
    await createAuthorTables();
    await queryInterface.addColumn('authors', 'mentorId', { type: DataTypes.INTEGER });
    const otherSequelize = createSingleTestSequelizeInstance();
    await otherSequelize.query('SELECT * FROM authors');

    await queryInterface.changeColumn('authors', 'mentorId', {
      type: DataTypes.INTEGER,
      references: { table: 'authors', key: 'id' },
    });
    const foreignKeys = await otherSequelize.query<{ from: string }>(
      // @ts-expect-error -- only the query generator of SQLite has this method
      otherSequelize.queryGenerator.foreignKeyListQuery('authors'),
      { type: QueryTypes.SELECT },
    );

    expect(foreignKeys.map(({ from }) => from)).to.deep.equal(['mentorId']);
  });

  it('removes a constraint of a column that was renamed to an empty name', async () => {
    await createAuthorTables();
    await queryInterface.addConstraint('authors', {
      name: 'authors_email',
      type: 'UNIQUE',
      fields: ['email'],
    });

    await queryInterface.renameColumn('authors', 'email', '');
    await queryInterface.removeConstraint('authors', 'authors_email');
    await queryInterface.bulkInsert('authors', [
      { id: 2, name: 'Jane Austen', '': 'jane@example.com' },
    ]);

    expect(await queryInterface.select(null, 'authors', {})).to.have.length(2);
  });

  it('shows the referenced table of a foreign key with another reference in a comment', async () => {
    await createAuthorTables();
    await sequelize.query(
      'CREATE TABLE `reviews` (`status` TEXT, `authorId` INTEGER, FOREIGN KEY (`authorId`) /* REFERENCES `books` (`id`) */ REFERENCES `authors` (`id`))',
    );

    await queryInterface.renameColumn('reviews', 'authorId', 'writerId');
    const constraints = await queryInterface.showConstraints('reviews');

    expect(
      constraints.map(({ columnNames, referencedTableName }) => ({
        columnNames,
        referencedTableName,
      })),
    ).to.deep.equal([{ columnNames: ['writerId'], referencedTableName: 'authors' }]);
  });

  it('shows the constraints of renamed columns', async () => {
    await sequelize.query(
      "CREATE TABLE `authors` (/* the `key` */ `id` INTEGER PRIMARY KEY, `email` TEXT UNIQUE, `note` TEXT DEFAULT 'short, UNIQUE')",
    );

    await queryInterface.renameColumn('authors', 'id', 'authorId');
    await queryInterface.renameColumn('authors', 'email', 'mail');

    const constraints = await queryInterface.showConstraints('authors');
    expect(
      constraints.map(({ constraintType, columnNames }) => ({ constraintType, columnNames })),
    ).to.deep.equal([
      { constraintType: 'PRIMARY KEY', columnNames: ['authorId'] },
      { constraintType: 'UNIQUE', columnNames: ['mail'] },
    ]);
  });

  async function getForeignKeys(tableName: string) {
    const foreignKeys = await sequelize.query<{
      from: string;
      table: string;
      to: string;
      on_delete: string;
    }>(`PRAGMA foreign_key_list(\`${tableName}\`)`, { type: QueryTypes.SELECT });

    return foreignKeys.map(({ from, table, to, on_delete }) => ({ from, table, to, on_delete }));
  }

  async function createNotesTable() {
    await queryInterface.createTable('notes', {
      id: { type: DataTypes.INTEGER, primaryKey: true },
      bookId: {
        type: DataTypes.INTEGER,
        references: { table: 'books', key: 'id' },
        onDelete: 'CASCADE',
      },
    });
    await queryInterface.bulkInsert('notes', [{ id: 1, bookId: 1 }]);
  }

  async function expectNotesToBeKept() {
    expect(await queryInterface.select(null, 'notes', {})).to.deep.equal([{ id: 1, bookId: 1 }]);
  }

  function defineBook(foreignKey: string) {
    return sequelize.define(
      'Book',
      {
        title: DataTypes.STRING,
        [foreignKey]: {
          type: DataTypes.INTEGER,
          references: { table: 'authors', key: 'id' },
          onDelete: 'CASCADE',
        },
      },
      { tableName: 'books', timestamps: false },
    );
  }

  async function expectTableNotToBeRecreated(tableName: string) {
    await expect(
      queryInterface.changeColumn(tableName, 'state', { type: DataTypes.STRING }),
    ).to.be.rejectedWith('cannot be recreated');
    await expect(queryInterface.removeColumn(tableName, 'state')).to.be.rejectedWith(
      'cannot be recreated',
    );
  }

  async function expectReferencingRowsToBeKept(options: QueryRawOptions = {}) {
    expect(await queryInterface.select(null, 'books', options)).to.deep.equal([
      { id: 1, title: 'Emma', authorId: 1 },
    ]);
    expect(await queryInterface.select(null, 'letters', options)).to.deep.equal([
      { id: 1, authorId: 1 },
    ]);
  }

  async function createAuthorTables() {
    const id = { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true };
    const authorId = { type: DataTypes.INTEGER, references: { table: 'authors', key: 'id' } };

    await queryInterface.createTable('authors', {
      id,
      name: DataTypes.STRING,
      email: DataTypes.STRING,
      country: DataTypes.STRING,
    });
    await queryInterface.createTable('books', {
      id,
      title: DataTypes.STRING,
      authorId: { ...authorId, onDelete: 'CASCADE' },
    });
    await queryInterface.createTable('letters', {
      id,
      authorId: { ...authorId, onDelete: 'SET NULL' },
    });

    await queryInterface.bulkInsert('authors', [
      { id: 1, name: 'Jane Austen', email: 'jane@example.com', country: 'GB' },
    ]);
    await queryInterface.bulkInsert('books', [{ id: 1, title: 'Emma', authorId: 1 }]);
    await queryInterface.bulkInsert('letters', [{ id: 1, authorId: 1 }]);
  }
});
