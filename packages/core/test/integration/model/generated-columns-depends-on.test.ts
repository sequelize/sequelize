import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  ModelStatic,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, Model, QueryTypes, sql } from '@sequelize/core';
import { logger } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/logger.js';
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  BelongsToMany,
  GeneratedAs,
  NotNull,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { setTimeout as delay } from 'node:timers/promises';
import sinon from 'sinon';
import { sequelize } from '../support.js';

const dialect = sequelize.dialect;

let modelCount = 0;

// the newest active link of the first type in the chain whose customer is not deleted
const primaryCustomerExpression = sql`(
  SELECT link."customerId" FROM dep_links AS link
    JOIN dep_customers AS customer ON customer.id = link."customerId" AND customer."deletedAt" IS NULL
   WHERE link."projectId" = ${sql.attribute('id')} AND link."endAt" IS NULL AND link.type IN ('primary', 'secondary', 'fallback')
   ORDER BY array_position(ARRAY['primary', 'secondary', 'fallback']::varchar[], link.type), link.id DESC
   LIMIT 1
)`;

async function defineModels({ dependsOn = true, projectTable = 'dep_projects' } = {}) {
  const suffix = modelCount++;

  @Table({ modelName: `DepCustomer${suffix}`, tableName: 'dep_customers', paranoid: true })
  class Customer extends Model<InferAttributes<Customer>, InferCreationAttributes<Customer>> {
    declare id: CreationOptional<number>;

    @Attribute(DataTypes.STRING)
    @NotNull
    declare name: string;
  }

  @Table({ modelName: `DepLink${suffix}`, tableName: 'dep_links', timestamps: false })
  class Link extends Model<InferAttributes<Link>, InferCreationAttributes<Link>> {
    @Attribute(DataTypes.INTEGER)
    @PrimaryKey
    @AutoIncrement
    declare id: CreationOptional<number>;

    @Attribute(DataTypes.INTEGER)
    @NotNull
    declare customerId: number;

    @Attribute(DataTypes.INTEGER)
    @NotNull
    declare projectId: number;

    @Attribute(DataTypes.STRING)
    @NotNull
    declare type: string;

    @Attribute(DataTypes.DATE)
    declare endAt: Date | null;
  }

  @Table({ modelName: `DepProject${suffix}`, tableName: projectTable, timestamps: false })
  class Project extends Model<InferAttributes<Project>, InferCreationAttributes<Project>> {
    declare id: CreationOptional<number>;

    @Attribute(DataTypes.STRING)
    declare title: string | null;

    @Attribute(DataTypes.INTEGER)
    @GeneratedAs(
      dependsOn
        ? { expression: primaryCustomerExpression, dependsOn: ['customers'] }
        : sql`NULL::integer`,
    )
    declare primaryCustomerId: CreationOptional<number | null>;

    @BelongsTo(() => Customer, { foreignKey: 'primaryCustomerId', foreignKeyConstraints: false })
    declare primaryCustomer?: NonAttribute<Customer>;

    @BelongsToMany(() => Customer, {
      through: { model: () => Link, unique: false },
      foreignKey: 'projectId',
      otherKey: 'customerId',
      inverse: { as: `projects${suffix}` },
    })
    declare customers?: NonAttribute<Customer[]>;
  }

  sequelize.addModels([Customer, Link, Project]);

  return { Customer, Link, Project };
}

// a model with a column that holds the name of its customer
function defineNote(Customer: ModelStatic, tableName = 'dep_notes') {
  const Note = sequelize.define<any>(
    `DepNote${modelCount++}`,
    {
      customerId: DataTypes.INTEGER,
      customerName: {
        type: DataTypes.STRING,
        generatedAs: {
          expression: sql`(SELECT customer.name FROM ${sql.identifier(Customer.table.tableName)} AS customer WHERE customer.id = ${sql.attribute('customerId')})`,
          dependsOn: ['customer'],
        },
      },
    },
    { tableName, timestamps: false },
  );
  Note.belongsTo(Customer, {
    as: 'customer',
    foreignKey: 'customerId',
    foreignKeyConstraints: false,
  });

  return Note;
}

// the triggers of the functions that maintain the generated columns of a table
async function countTriggers(table = 'dep_projects'): Promise<number> {
  const [{ count }] = await sequelize.query<{ count: string }>(
    `SELECT count(*) FROM pg_trigger JOIN pg_description ON objoid = tgfoid AND classoid = 'pg_proc'::regclass
      WHERE description = :description`,
    {
      type: QueryTypes.SELECT,
      replacements: { description: `sequelize generated columns of "${table}"` },
    },
  );

  return Number(count);
}

(dialect.supports.generatedColumns.dependsOn ? describe : describe.skip)(
  'Model generated columns that depend on other tables',
  () => {
    it('keeps the column up to date when the tables it reads change', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });

      const [fallback, secondary, primary] = await Customer.bulkCreate([
        { name: 'fallback' },
        { name: 'secondary' },
        { name: 'primary' },
      ]);
      const project = await Project.create({ title: 'first' });
      expect(project.primaryCustomerId).to.equal(null);

      const primaryCustomerId = async () => (await Project.findByPk(project.id))!.primaryCustomerId;

      await Link.create({ customerId: fallback.id, projectId: project.id, type: 'fallback' });
      expect(await primaryCustomerId()).to.equal(fallback.id);

      const secondaryLink = await Link.create({
        customerId: secondary.id,
        projectId: project.id,
        type: 'secondary',
      });
      expect(await primaryCustomerId()).to.equal(secondary.id);

      const primaryLink = await Link.create({
        customerId: primary.id,
        projectId: project.id,
        type: 'primary',
      });
      expect(await primaryCustomerId()).to.equal(primary.id);

      // ending a link falls back to the next type
      await primaryLink.update({ endAt: new Date() });
      expect(await primaryCustomerId()).to.equal(secondary.id);

      // soft-deleting and restoring a customer
      await secondary.destroy();
      expect(await primaryCustomerId()).to.equal(fallback.id);
      await secondary.restore();
      expect(await primaryCustomerId()).to.equal(secondary.id);

      await secondaryLink.destroy();
      expect(await primaryCustomerId()).to.equal(fallback.id);

      // writing the row recomputes it, and the instance holds the result
      await project.update({ title: 'second' });
      expect(project.primaryCustomerId).to.equal(fallback.id);

      const withCustomer = await Project.findByPk(project.id, { include: ['primaryCustomer'] });
      expect(withCustomer!.primaryCustomer!.name).to.equal('fallback');
    });

    it('refreshes every row changed by one statement', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });

      const [first, second] = await Customer.bulkCreate([{ name: 'first' }, { name: 'second' }]);
      const projects = await Project.bulkCreate([{ title: 'a' }, { title: 'b' }]);

      await Link.bulkCreate([
        { customerId: first.id, projectId: projects[0].id, type: 'fallback' },
        { customerId: second.id, projectId: projects[1].id, type: 'primary' },
      ]);

      const rows = await Project.findAll({ order: ['id'] });
      expect(rows.map(row => row.primaryCustomerId)).to.deep.equal([first.id, second.id]);

      // moving a link to another project refreshes both
      await Link.update({ projectId: projects[0].id }, { where: { customerId: second.id } });
      const moved = await Project.findAll({ order: ['id'] });
      expect(moved.map(row => row.primaryCustomerId)).to.deep.equal([second.id, null]);

      // a row whose primary key changes has no old row to compare with
      await sequelize.query(
        'UPDATE dep_links SET id = id + 100, "projectId" = :projectId WHERE "customerId" = :customerId',
        { replacements: { projectId: projects[1].id, customerId: second.id } },
      );
      const renumbered = await Project.findAll({ order: ['id'] });
      expect(renumbered.map(row => row.primaryCustomerId)).to.deep.equal([first.id, second.id]);
    });

    it('leaves the rows alone when an update does not change the columns it reads', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });

      const customer = await Customer.create({ name: 'fallback' });
      const project = await Project.create({ title: 'a' });
      await Link.create({ customerId: customer.id, projectId: project.id, type: 'fallback' });

      // runs a statement in a transaction that stays open while another connection locks the project
      async function lockAfter(statement: string) {
        const transaction = await sequelize.startUnmanagedTransaction();
        try {
          await sequelize.query(statement, { transaction });
          await sequelize.query('SELECT FROM dep_projects FOR UPDATE NOWAIT');
        } finally {
          await transaction.rollback();
        }
      }

      // the expression reads the id and deletedAt of customers, not their name
      await lockAfter(`UPDATE dep_customers SET name = 'renamed'`);
      await lockAfter('UPDATE dep_links SET type = type');
      await expect(lockAfter('UPDATE dep_customers SET "deletedAt" = now()')).to.be.rejectedWith(
        'could not obtain lock',
      );
    });

    it('computes each row once', async () => {
      const { Customer } = await defineModels();
      await Customer.sync({ force: true });
      await sequelize.query(`CREATE SEQUENCE dep_runs;
        CREATE FUNCTION dep_counted(value text) RETURNS text LANGUAGE sql AS $$ SELECT nextval('dep_runs'); SELECT value $$;`);

      // the number of times the expression ran since the last call
      async function runs(): Promise<number> {
        const [{ count }] = await sequelize.query<{ count: string }>(
          'SELECT CASE WHEN is_called THEN last_value ELSE 0 END AS count FROM dep_runs',
          { type: QueryTypes.SELECT },
        );
        await sequelize.query(`SELECT setval('dep_runs', 1, false)`);

        return Number(count);
      }

      @Table({
        modelName: `DepInvoice${modelCount++}`,
        tableName: 'dep_invoices',
        timestamps: false,
      })
      class Invoice extends Model<InferAttributes<Invoice>, InferCreationAttributes<Invoice>> {
        declare id: CreationOptional<number>;

        @Attribute(DataTypes.INTEGER)
        declare customerId: number;

        @Attribute(DataTypes.STRING)
        declare note: string | null;

        @Attribute(DataTypes.STRING)
        @GeneratedAs({
          expression: sql`dep_counted((SELECT customer.name FROM dep_customers AS customer WHERE customer.id = ${sql.attribute('customerId')}))`,
          dependsOn: ['customer'],
        })
        declare customerName: CreationOptional<string | null>;

        @BelongsTo(() => Customer, { foreignKey: 'customerId', foreignKeyConstraints: false })
        declare customer?: NonAttribute<InstanceType<typeof Customer>>;
      }

      sequelize.addModels([Invoice]);

      try {
        const [fallback, secondary] = await Customer.bulkCreate([
          { name: 'fallback' },
          { name: 'secondary' },
        ]);
        // a row that exists before the triggers
        await sequelize.queryInterface.createTable('dep_invoices', {
          id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
          customerId: DataTypes.INTEGER,
          note: DataTypes.STRING,
          customerName: DataTypes.STRING,
        });
        await sequelize.query('INSERT INTO dep_invoices ("customerId") VALUES (:id)', {
          replacements: { id: fallback.id },
        });
        await runs();

        await sequelize.queryInterface.syncGeneratedColumnTriggers(Invoice);
        expect(await runs()).to.equal(1);
        const invoice = await Invoice.findOne({ rejectOnEmpty: true });
        expect(invoice.customerName).to.equal('fallback');

        await Invoice.create({ customerId: secondary.id });
        expect(await runs()).to.equal(1);

        // the refresh does not run the trigger of the row again
        await fallback.update({ name: 'renamed' });
        expect(await runs()).to.equal(1);
        await invoice.reload();
        expect(invoice.customerName).to.equal('renamed');

        // columns it does not read
        await sequelize.query('UPDATE dep_customers SET "updatedAt" = now()');
        await invoice.update({ note: 'paid' });
        expect(await runs()).to.equal(0);

        await invoice.update({ customerId: secondary.id });
        expect(await runs()).to.equal(1);
        expect(invoice.customerName).to.equal('secondary');

        // a direct write is computed again
        await sequelize.query(`UPDATE dep_invoices SET "customerName" = 'forged'`);
        expect(await runs()).to.equal(2);
        await invoice.reload();
        expect(invoice.customerName).to.equal('secondary');
      } finally {
        await Invoice.drop();
        await sequelize.query('DROP FUNCTION dep_counted(text); DROP SEQUENCE dep_runs;');
      }
    });

    it('computes a row whose columns an earlier trigger changes', async () => {
      const { Customer } = await defineModels();
      const Note = defineNote(Customer);
      await Customer.sync({ force: true });
      await Note.sync({ force: true });
      const [first, second] = await Customer.bulkCreate([{ name: 'first' }, { name: 'second' }]);
      const note = await Note.create({ customerId: first.id });
      await sequelize.query(`ALTER TABLE dep_notes ADD COLUMN moved boolean;
        CREATE FUNCTION dep_a_move() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW."customerId" = ${second.id}; RETURN NEW; END $$;
        CREATE TRIGGER a_move BEFORE UPDATE ON dep_notes FOR EACH ROW EXECUTE FUNCTION dep_a_move();`);

      try {
        await sequelize.query('UPDATE dep_notes SET moved = true');
        await note.reload();
        expect(note.customerName).to.equal('second');
      } finally {
        await Note.drop();
        await sequelize.query('DROP FUNCTION dep_a_move()');
      }
    });

    it('refreshes on every update when Postgres cannot tell the columns it reads', async () => {
      const { Customer } = await defineModels();
      await Customer.sync({ force: true });

      @Table({ modelName: `DepNote${modelCount++}`, tableName: 'dep_notes', timestamps: false })
      class Note extends Model<InferAttributes<Note>, InferCreationAttributes<Note>> {
        declare id: CreationOptional<number>;

        @Attribute(DataTypes.INTEGER)
        declare customerId: number;

        // reads the customer whole-row
        @Attribute(DataTypes.STRING)
        @GeneratedAs({
          expression: sql`(SELECT row_to_json(customer)->>'name' FROM dep_customers AS customer WHERE customer.id = ${sql.attribute('customerId')})`,
          dependsOn: ['customer'],
        })
        declare customerName: CreationOptional<string | null>;

        @BelongsTo(() => Customer, { foreignKey: 'customerId', foreignKeyConstraints: false })
        declare customer?: NonAttribute<InstanceType<typeof Customer>>;
      }

      sequelize.addModels([Note]);
      await Note.sync({ force: true });
      // one trigger on the table itself, which runs on every update
      expect(await countTriggers('dep_notes')).to.equal(4);

      const customer = await Customer.create({ name: 'fallback' });
      const note = await Note.create({ customerId: customer.id });
      await customer.update({ name: 'renamed' });
      await note.reload();
      expect(note.customerName).to.equal('renamed');
      await Note.drop();
    });

    it('lets sync alter a table whose trigger names the columns the expression reads', async () => {
      const { Customer } = await defineModels();
      await Customer.sync({ force: true });

      @Table({ modelName: `DepNote${modelCount++}`, tableName: 'dep_notes', timestamps: false })
      class Note extends Model<InferAttributes<Note>, InferCreationAttributes<Note>> {
        declare id: CreationOptional<number>;

        @Attribute(DataTypes.INTEGER)
        declare customerId: number;

        @Attribute(DataTypes.STRING)
        @GeneratedAs({
          expression: sql`(SELECT customer.name FROM dep_customers AS customer WHERE customer.id = ${sql.attribute('customerId')})`,
          dependsOn: ['customer'],
        })
        declare customerName: CreationOptional<string | null>;

        @BelongsTo(() => Customer, { foreignKey: 'customerId', foreignKeyConstraints: false })
        declare customer?: NonAttribute<InstanceType<typeof Customer>>;
      }

      sequelize.addModels([Note]);
      await Note.sync({ force: true });
      // Postgres refuses to alter the type of "customerId" while a trigger names it
      await Note.sync({ alter: true });

      const customer = await Customer.create({ name: 'fallback' });
      const note = await Note.create({ customerId: customer.id });
      await customer.update({ name: 'renamed' });
      await note.reload();
      expect(note.customerName).to.equal('renamed');
      await Note.drop();
    });

    it('creates the triggers when the tables it reads are created after the model', async () => {
      const { Customer, Link, Project } = await defineModels();
      // the link table does not exist when the project table syncs
      await Project.sync({ force: true });
      await Customer.sync({ force: true });
      await Link.sync({ force: true });

      const customer = await Customer.create({ name: 'fallback' });
      const project = await Project.create({ title: 'a' });
      await Link.create({ customerId: customer.id, projectId: project.id, type: 'fallback' });

      await project.reload();
      expect(project.primaryCustomerId).to.equal(customer.id);

      // an insert and an update trigger on the table itself, and an insert, update and delete trigger on each of the 2 tables read
      expect(await countTriggers()).to.equal(8);

      // syncing again replaces them
      await Project.sync();
      expect(await countTriggers()).to.equal(8);
    });

    it('drops the triggers once the attribute no longer depends on other tables', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });
      expect(await countTriggers()).to.equal(8);

      const { Project: PlainProject } = await defineModels({ dependsOn: false });
      await sequelize.queryInterface.syncGeneratedColumnTriggers(PlainProject);
      expect(await countTriggers()).to.equal(0);

      // the tables it read work without the triggers
      const customer = await Customer.create({ name: 'fallback' });
      const project = await Project.create({ title: 'a' });
      await Link.create({ customerId: customer.id, projectId: project.id, type: 'fallback' });
    });

    it('drops the triggers on the tables it reads when its table is dropped', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });

      await Link.drop();
      await Project.drop();
      expect(await countTriggers()).to.equal(0);

      // writes to the remaining table do not run a trigger that updates the dropped one
      await Customer.update({ name: 'renamed' }, { where: {} });
    });

    it('drops the triggers of a table dropped without its model', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });
      await Customer.create({ name: 'fallback' });

      // a migration drops the table without loading any model
      sequelize.removeAllModels();
      await sequelize.queryInterface.dropTable('dep_projects', { cascade: true });
      expect(await countTriggers()).to.equal(0);
      await sequelize.query(`UPDATE dep_customers SET name = 'renamed'`);
    });

    it('moves the triggers when the table is renamed', async () => {
      const { Customer } = await defineModels();
      await Customer.sync({ force: true });
      await defineNote(Customer).sync({ force: true });
      const customer = await Customer.create({ name: 'fallback' });

      // without a model of the new table, writes to the other table must still work
      await sequelize.queryInterface.renameTable('dep_notes', 'dep_renamed_notes');
      expect(await countTriggers('dep_notes')).to.equal(0);
      await customer.update({ name: 'renamed' });

      const Note = defineNote(Customer);
      const RenamedNote = defineNote(Customer, 'dep_renamed_notes');
      await sequelize.queryInterface.renameTable('dep_renamed_notes', 'dep_notes');
      await Note.sync();
      await sequelize.queryInterface.renameTable('dep_notes', 'dep_renamed_notes');
      expect(await countTriggers('dep_renamed_notes')).to.equal(5);
      const note = await RenamedNote.create({ customerId: customer.id });
      await customer.update({ name: 'renamed again' });
      await note.reload();
      expect(note.customerName).to.equal('renamed again');
      await RenamedNote.drop();
    });

    it('does nothing on sync when the definition has not changed', async () => {
      const { Customer } = await defineModels();
      const Note = defineNote(Customer);
      await Customer.sync({ force: true });
      await Note.sync({ force: true });

      const queries: string[] = [];
      const logging = (query: string) => void queries.push(query);
      await Customer.sync({ logging });
      await Note.sync({ logging });
      expect(queries.filter(query => /CREATE TRIGGER|LOCK TABLE|UPDATE "/.test(query))).to.be.empty;

      // the triggers on a table it reads go with that table
      await Customer.sync({ force: true });
      expect(await countTriggers('dep_notes')).to.equal(5);

      // an explicit call always computes the rows again
      await sequelize.queryInterface.syncGeneratedColumnTriggers(Note, { logging });
      expect(queries.some(query => query.includes('CREATE TRIGGER'))).to.equal(true);
      await Note.drop();
    });

    it('creates the triggers of each schema the model is synced in', async () => {
      const { Customer } = await defineModels();
      const Note = defineNote(Customer);
      await Customer.sync({ force: true });
      await sequelize.query('CREATE SCHEMA dep_one; CREATE SCHEMA dep_two');

      try {
        const notes = ['dep_one', 'dep_two'].map(schema => Note.withSchema(schema));
        for (const model of [...notes, Note]) {
          // eslint-disable-next-line no-await-in-loop -- DDL statements run in order
          await model.sync({ force: true });
        }

        // recreating the table they read restores the triggers of every schema
        await Customer.sync({ force: true });
        const customer = await Customer.create({ name: 'first' });
        const rows = await Promise.all(
          [...notes, Note].map(async model => model.create({ customerId: customer.id })),
        );
        await customer.update({ name: 'second' });
        await Promise.all(rows.map(async row => row.reload()));
        expect(rows.map(row => row.customerName)).to.deep.equal(['second', 'second', 'second']);
      } finally {
        await sequelize.query('DROP SCHEMA dep_one CASCADE; DROP SCHEMA dep_two CASCADE');
        await Note.drop();
      }
    });

    it('warns about tables that the expression reads and dependsOn does not cover', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });
      const Note = sequelize.define(
        `DepNote${modelCount++}`,
        {
          customerId: DataTypes.INTEGER,
          linkCount: {
            type: DataTypes.INTEGER,
            generatedAs: {
              expression: sql`(SELECT count(link.id)::integer FROM dep_customers AS customer, dep_links AS link WHERE customer.id = ${sql.attribute('customerId')} AND link."customerId" = customer.id)`,
              dependsOn: ['customer'],
            },
          },
        },
        { tableName: 'dep_notes', timestamps: false },
      );
      Note.belongsTo(Customer, {
        as: 'customer',
        foreignKey: 'customerId',
        foreignKeyConstraints: false,
      });

      const warn = sinon.stub(logger, 'warn');
      try {
        await Note.sync({ force: true });
        expect(warn.args.flat().join('')).to.include('read dep_links, which');
      } finally {
        warn.restore();
        await Note.drop();
      }
    });

    // starts `second` while the transaction of `first` is open
    async function overlap(first: string, second: string) {
      const transaction = await sequelize.startUnmanagedTransaction();
      let secondQuery;
      try {
        await sequelize.query(first, { transaction });
        secondQuery = sequelize.query(second);
        await delay(100);
        await transaction.commit();
      } catch (error) {
        await transaction.rollback();
        throw error;
      }

      await secondQuery;
    }

    it('keeps the column right when its row and the row it reads change at the same time', async () => {
      const { Customer } = await defineModels();
      const Note = defineNote(Customer);
      await Customer.sync({ force: true });
      await Note.sync({ force: true });
      const customer = await Customer.create({ name: 'old' });

      const insert = `INSERT INTO dep_notes ("customerId") VALUES (${customer.id})`;
      await overlap(insert, `UPDATE dep_customers SET name = 'new'`);
      await overlap(`UPDATE dep_customers SET name = 'newer'`, insert);

      const notes = await Note.findAll();
      expect(notes.map(note => note.customerName)).to.deep.equal(['newer', 'newer']);
      await Note.drop();
    });

    it('keeps the column right when a link and the row it links change at the same time', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });
      const customer = await Customer.create({ name: 'fallback' });
      const project = await Project.create({ title: 'a' });

      const link = `INSERT INTO dep_links ("customerId", "projectId", type) VALUES (${customer.id}, ${project.id}, 'primary')`;
      await overlap(link, 'UPDATE dep_customers SET "deletedAt" = now()');
      await project.reload();
      expect(project.primaryCustomerId).to.equal(null);

      await sequelize.query('DELETE FROM dep_links; UPDATE dep_customers SET "deletedAt" = NULL');
      await overlap('UPDATE dep_customers SET "deletedAt" = now()', link);
      await project.reload();
      expect(project.primaryCustomerId).to.equal(null);
    });

    it('supports a generated primary key, and any text in the expression', async () => {
      const { Customer } = await defineModels();
      await Customer.sync({ force: true });
      const Account = sequelize.define<any>(
        `DepAccount${modelCount++}`,
        {
          customerId: DataTypes.INTEGER,
          id: {
            type: DataTypes.STRING,
            primaryKey: true,
            generatedAs: {
              expression: sql`(SELECT '$sequelize$' || customer.id FROM dep_customers AS customer WHERE customer.id = ${sql.attribute('customerId')})`,
              dependsOn: ['customer'],
            },
          },
        },
        { tableName: 'dep_accounts', timestamps: false },
      );
      Account.belongsTo(Customer, {
        as: 'customer',
        foreignKey: 'customerId',
        foreignKeyConstraints: false,
      });
      await Account.sync({ force: true });

      const customer = await Customer.create({ name: 'fallback' });
      const account = await Account.create({ customerId: customer.id });
      expect(account.id).to.equal(`$sequelize$${customer.id}`);
      await Account.drop();
    });

    it('keeps the triggers of a table that Postgres refuses to drop', async () => {
      const { Customer } = await defineModels();
      const Note = defineNote(Customer);
      await Customer.sync({ force: true });
      await Note.sync({ force: true });
      await sequelize.query(
        'CREATE TABLE dep_note_replies ("noteId" INTEGER REFERENCES dep_notes (id))',
      );

      try {
        await expect(Note.drop()).to.be.rejectedWith('other objects depend on it');
        expect(await countTriggers('dep_notes')).to.equal(5);
      } finally {
        await sequelize.query('DROP TABLE dep_note_replies');
        await Note.drop();
      }
    });

    it('lets a migration remove the column, or a column it reads', async () => {
      const { Customer } = await defineModels();
      const Note = defineNote(Customer);
      await Customer.sync({ force: true });

      for (const column of ['customerName', 'customerId']) {
        // eslint-disable-next-line no-await-in-loop -- both use the same table
        await Note.sync({ force: true });
        // eslint-disable-next-line no-await-in-loop
        await sequelize.queryInterface.addColumn('dep_notes', 'unrelated', DataTypes.INTEGER);
        // eslint-disable-next-line no-await-in-loop
        await sequelize.queryInterface.removeColumn('dep_notes', 'unrelated');
        // eslint-disable-next-line no-await-in-loop
        expect(await countTriggers('dep_notes')).to.equal(5);

        // eslint-disable-next-line no-await-in-loop
        await sequelize.queryInterface.removeColumn('dep_notes', column);
        // eslint-disable-next-line no-await-in-loop
        expect(await countTriggers('dep_notes')).to.equal(0);
      }

      await Note.drop();
    });

    it('leaves alone the functions of a table of the same name in another schema', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });
      await sequelize.query(`DROP SCHEMA IF EXISTS dep_other CASCADE; CREATE SCHEMA dep_other;
        CREATE FUNCTION dep_other.maintain() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
        COMMENT ON FUNCTION dep_other.maintain() IS 'sequelize generated columns of "dep_projects"';`);

      try {
        await Project.sync();
        expect(await countTriggers()).to.equal(8);
        const [{ exists }] = await sequelize.query<{ exists: boolean }>(
          `SELECT to_regprocedure('dep_other.maintain()') IS NOT NULL AS exists`,
          { type: QueryTypes.SELECT },
        );
        expect(exists).to.equal(true);
      } finally {
        await sequelize.query('DROP SCHEMA dep_other CASCADE');
      }
    });

    it('lets concurrent syncs of the same table take turns', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });

      await Promise.all([
        sequelize.queryInterface.syncGeneratedColumnTriggers(Project),
        sequelize.queryInterface.syncGeneratedColumnTriggers(Project),
      ]);
      expect(await countTriggers()).to.equal(8);
    });

    it('names the triggers of a table with a non-ASCII name within the identifier limit', async () => {
      const projectTable = '位置'.repeat(10);
      const { Customer, Link, Project } = await defineModels({ projectTable });
      await Customer.sync({ force: true });
      await Project.sync({ force: true });
      await Link.sync({ force: true });

      expect(await countTriggers(projectTable)).to.equal(8);
      await Link.drop();
      await Project.drop();
    });

    it('refreshes when a citext column it reads only changes case', async () => {
      await sequelize.query('CREATE EXTENSION IF NOT EXISTS citext');
      const Tag = sequelize.define<any>(
        `DepTag${modelCount++}`,
        { name: DataTypes.CITEXT },
        { tableName: 'dep_tags', timestamps: false },
      );
      const Note = defineNote(Tag);
      await Tag.sync({ force: true });
      await Note.sync({ force: true });

      const tag = await Tag.create({ name: 'acme' });
      const note = await Note.create({ customerId: tag.id });
      await tag.update({ name: 'ACME' });
      await note.reload();
      expect(note.customerName).to.equal('ACME');
      await Note.drop();
    });

    it('refreshes each association to the same table', async () => {
      const { Customer } = await defineModels();
      await Customer.sync({ force: true });

      @Table({ modelName: `DepOrder${modelCount++}`, tableName: 'dep_orders', timestamps: false })
      class Order extends Model<InferAttributes<Order>, InferCreationAttributes<Order>> {
        declare id: CreationOptional<number>;

        @Attribute(DataTypes.INTEGER)
        declare billingCustomerId: number;

        @Attribute(DataTypes.INTEGER)
        declare shippingCustomerId: number;

        @Attribute(DataTypes.JSON)
        @GeneratedAs({
          expression: sql`(SELECT json_build_array(billing.name, shipping.name) FROM dep_customers AS billing, dep_customers AS shipping
            WHERE billing.id = ${sql.attribute('billingCustomerId')} AND shipping.id = ${sql.attribute('shippingCustomerId')})`,
          dependsOn: ['billingCustomer', 'shippingCustomer'],
        })
        declare names: CreationOptional<string[] | null>;

        @BelongsTo(() => Customer, {
          foreignKey: 'billingCustomerId',
          foreignKeyConstraints: false,
        })
        declare billingCustomer?: NonAttribute<InstanceType<typeof Customer>>;

        @BelongsTo(() => Customer, {
          foreignKey: 'shippingCustomerId',
          foreignKeyConstraints: false,
        })
        declare shippingCustomer?: NonAttribute<InstanceType<typeof Customer>>;
      }

      sequelize.addModels([Order]);
      // a json column has no equality operator, which the refresh of the existing rows needs
      await Order.sync({ force: true });

      const [billing, shipping] = await Customer.bulkCreate([
        { name: 'billing' },
        { name: 'shipping' },
      ]);
      const order = await Order.create({
        billingCustomerId: billing.id,
        shippingCustomerId: shipping.id,
      });
      expect(order.names).to.deep.equal(['billing', 'shipping']);

      await billing.update({ name: 'billed' });
      await shipping.update({ name: 'shipped' });
      await order.reload();
      expect(order.names).to.deep.equal(['billed', 'shipped']);
      await Order.drop();
    });

    it('fills existing rows when a migration adds the column', async () => {
      const { Customer, Link, Project } = await defineModels();
      await Customer.sync({ force: true });
      await sequelize.queryInterface.createTable('dep_projects', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        title: DataTypes.STRING,
      });
      await Link.sync({ force: true });

      const customer = await Customer.create({ name: 'fallback' });
      const [{ id: projectId }] = await sequelize.query<{ id: number }>(
        `INSERT INTO dep_projects (title) VALUES ('a') RETURNING id`,
        { type: QueryTypes.SELECT },
      );
      await Link.create({ customerId: customer.id, projectId, type: 'fallback' });

      await sequelize.queryInterface.addColumn('dep_projects', 'primaryCustomerId', {
        type: DataTypes.INTEGER,
        generatedAs: { expression: primaryCustomerExpression, dependsOn: ['customers'] },
      });
      await sequelize.queryInterface.syncGeneratedColumnTriggers(Project);

      expect((await Project.findByPk(projectId))!.primaryCustomerId).to.equal(customer.id);
    });

    it('maintains the columns that exist when the model declares later ones', async () => {
      const { Customer } = await defineModels();
      const Note = defineNote(Customer);
      // neither the column nor the table it reads exists yet
      const Region = sequelize.define(`DepRegion${modelCount++}`, {}, { tableName: 'dep_regions' });
      Note.mergeAttributesDefault({
        regionId: {
          type: DataTypes.INTEGER,
          generatedAs: {
            expression: sql`(SELECT max(id) FROM dep_regions)`,
            dependsOn: ['region'],
          },
        },
      });
      Note.belongsTo(Region, {
        as: 'region',
        foreignKey: 'customerId',
        foreignKeyConstraints: false,
      });
      await Customer.sync({ force: true });
      await sequelize.queryInterface.createTable('dep_notes', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        customerId: DataTypes.INTEGER,
        customerName: DataTypes.STRING,
      });

      await sequelize.queryInterface.syncGeneratedColumnTriggers(Note);
      expect(await countTriggers('dep_notes')).to.equal(5);
      await Note.drop();
    });
  },
);
