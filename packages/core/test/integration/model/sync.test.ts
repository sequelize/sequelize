import { DataTypes, Deferrable, Model, UniqueConstraintError } from '@sequelize/core';
import { expect } from 'chai';
import isEqual from 'lodash/isEqual.js';
import sinon from 'sinon';
import {
  createSingleTestSequelizeInstance,
  getTestDialect,
  getTestDialectTeaser,
  sequelize,
} from '../support.js';

const dialect = getTestDialect();

describe(getTestDialectTeaser('Model.sync & Sequelize#sync'), () => {
  if (dialect === 'mssql') {
    it('updates existing column comments and adds missing ones on alter', async () => {
      const Item = sequelize.define('Item', {
        name: { type: DataTypes.STRING, comment: 'Original name' },
        code: DataTypes.STRING,
      });
      await Item.sync();

      Item.modelDefinition.rawAttributes.name.comment = 'Updated name';
      Item.modelDefinition.rawAttributes.code.comment = 'Item code';
      Item.modelDefinition.refreshAttributes();
      await Item.sync({ alter: true });

      const columns = await sequelize.queryInterface.describeTable(Item.table);
      expect(columns.name.comment).to.equal('Updated name');
      expect(columns.code.comment).to.equal('Item code');
    });
  }

  if (['mysql', 'mssql', 'db2', 'ibmi', 'oracle'].includes(dialect)) {
    it('throws a clear error for unique attributes whose type cannot be unique', async () => {
      const Item = sequelize.define(
        'UniqueText',
        { value: { type: DataTypes.TEXT, unique: true } },
        { tableName: 'unique_texts', timestamps: false },
      );

      await expect(Item.sync({ force: true })).to.be.rejectedWith(
        Error,
        `Column "value" cannot be unique: ${dialect} does not support unique constraints on`,
      );
      expect(await sequelize.queryInterface.tableExists('unique_texts')).to.equal(false);
    });

    // Oracle cannot alter CLOB columns (ORA-22859), so "alter" fails on the TEXT column
    // before it reaches the index validation.
    if (dialect !== 'oracle') {
      it('throws a clear error before adding unique indexes whose columns cannot be unique', async () => {
        // Create the table without the unique index, so that "alter" reaches
        // the index validation of Model.sync instead of the one of createTable.
        await sequelize.queryInterface.createTable('unique_texts', {
          id: { type: DataTypes.INTEGER, primaryKey: true },
          value: DataTypes.TEXT,
        });
        const Item = sequelize.define(
          'UniqueText',
          { value: DataTypes.TEXT },
          {
            tableName: 'unique_texts',
            timestamps: false,
            indexes: [{ unique: true, fields: ['value'] }],
          },
        );

        await expect(Item.sync({ alter: true })).to.be.rejectedWith(
          Error,
          `Column "value" cannot be unique: ${dialect} does not support unique constraints on`,
        );
      });
    }

    it('throws a clear error when creating the table of a unique index whose column cannot be unique', async () => {
      const Item = sequelize.define(
        'UniqueText',
        { value: DataTypes.TEXT },
        {
          tableName: 'unique_texts',
          timestamps: false,
          indexes: [{ unique: true, fields: ['value'] }],
        },
      );

      // The table does not exist yet, so sync creates it and validates model.uniqueKeys.
      await expect(Item.sync()).to.be.rejectedWith(
        Error,
        `Column "value" cannot be unique: ${dialect} does not support unique constraints on`,
      );
    });
  }

  if (['mysql', 'mariadb'].includes(dialect)) {
    it('adds unique prefix indexes on TEXT columns', async () => {
      const Item = sequelize.define(
        'UniqueText',
        { value: DataTypes.TEXT },
        {
          tableName: 'unique_texts',
          timestamps: false,
          indexes: [{ unique: true, fields: [{ name: 'value', length: 10 }] }],
        },
      );

      await Item.sync({ force: true });

      const indexes = await sequelize.queryInterface.showIndex('unique_texts');
      expect(indexes.filter(index => index.unique && !index.primary)).to.have.length(1);
    });
  }

  it('removes a column if it exists in the databases schema but not the model', async () => {
    const User = sequelize.define('testSync', {
      name: DataTypes.STRING,
      age: DataTypes.INTEGER,
      badgeNumber: { type: DataTypes.INTEGER, columnName: 'badge_number' },
    });

    await sequelize.sync();

    const descr1 = await User.describe();
    expect(descr1).to.have.ownProperty('name');
    expect(descr1).to.have.ownProperty('age');
    expect(descr1).to.have.ownProperty('badge_number');

    sequelize.define('testSync', {
      name: DataTypes.STRING,
    });

    await sequelize.sync({ alter: true });

    const descr2 = await User.describe();
    expect(descr2).to.have.ownProperty('name');
    expect(descr2).to.not.have.ownProperty('age');
    expect(descr2).to.not.have.ownProperty('badge_number');
  });

  it('adds a column if it exists in the model but not the database', async () => {
    const testSync = sequelize.define('testSync', {
      name: DataTypes.STRING,
    });

    await sequelize.sync();

    const descr1 = await testSync.describe();
    expect(descr1).to.have.ownProperty('name');

    await sequelize.define('testSync', {
      name: DataTypes.STRING,
      age: DataTypes.INTEGER,
      height: { type: DataTypes.INTEGER, columnName: 'height_cm' },
    });

    await sequelize.sync({ alter: true });
    const descr2 = await testSync.describe();
    expect(descr2).to.have.ownProperty('name');
    expect(descr2).to.have.ownProperty('age');
    expect(descr2).to.have.ownProperty('height_cm');
    expect(descr2).not.to.have.ownProperty('height');
  });

  it('does not remove columns if drop is set to false in alter configuration', async () => {
    const testSync = sequelize.define('testSync', {
      name: DataTypes.STRING,
      age: DataTypes.INTEGER,
    });
    await sequelize.sync();

    await sequelize.define('testSync', {
      name: DataTypes.STRING,
    });

    await sequelize.sync({ alter: { drop: false } });
    const data = await testSync.describe();
    expect(data).to.have.ownProperty('name');
    expect(data).to.have.ownProperty('age');
  });

  it('removes columns if drop is set to true in alter configuration', async () => {
    const testSync = sequelize.define('testSync', {
      name: DataTypes.STRING,
      age: DataTypes.INTEGER,
    });
    await sequelize.sync();

    await sequelize.define('testSync', {
      name: DataTypes.STRING,
    });

    await sequelize.sync({ alter: { drop: true } });
    const data = await testSync.describe();
    expect(data).to.have.ownProperty('name');
    expect(data).not.to.have.ownProperty('age');
  });

  it('alters a column using the correct column name (#9515)', async () => {
    const testSync = sequelize.define('testSync', {
      name: DataTypes.STRING,
    });

    await sequelize.sync();

    await sequelize.define('testSync', {
      name: DataTypes.STRING,
      badgeNumber: { type: DataTypes.INTEGER, columnName: 'badge_number' },
    });

    await sequelize.sync({ alter: true });
    const data = await testSync.describe();
    expect(data).to.have.ownProperty('badge_number');
    expect(data).not.to.have.ownProperty('badgeNumber');
  });

  // IBM i can't alter INTEGER -> STRING
  if (dialect !== 'ibmi') {
    it('changes a column if it exists in the model but is different in the database', async () => {
      const testSync = sequelize.define('testSync', {
        name: DataTypes.STRING,
        age: DataTypes.INTEGER,
      });
      await sequelize.sync();

      await sequelize.define('testSync', {
        name: DataTypes.STRING,
        age: DataTypes.STRING,
      });

      await sequelize.sync({ alter: true });
      const data: any = await testSync.describe();
      expect(data).to.have.ownProperty('age');
      if (dialect === 'sqlite3') {
        // sqlite3 does not have a text type with a configurable max width. It uses TEXT which is unlimited.
        expect(data.age.type).to.have.string('TEXT');
      } else {
        expect(data.age.type).to.have.string('VAR'); // CHARACTER VARYING, VARCHAR(n)
      }
    });
  }

  it('does not alter table if data type does not change', async () => {
    const testSync = sequelize.define<any>('testSync', {
      name: DataTypes.STRING,
      age: DataTypes.STRING,
    });
    await sequelize.sync();
    await testSync.create({ name: 'test', age: '1' });
    await sequelize.sync({ alter: true });
    const data = await testSync.findOne();
    expect(data.name).to.eql('test');
    expect(data.age).to.eql('1');
  });

  it('should properly alter tables when there are foreign keys', async () => {
    const foreignKeyTestSyncA = sequelize.define('foreignKeyTestSyncA', {
      dummy: DataTypes.STRING,
    });

    const foreignKeyTestSyncB = sequelize.define('foreignKeyTestSyncB', {
      dummy: DataTypes.STRING,
    });

    foreignKeyTestSyncA.hasMany(foreignKeyTestSyncB);
    foreignKeyTestSyncB.belongsTo(foreignKeyTestSyncA);

    await sequelize.sync({ alter: true });
    await sequelize.sync({ alter: true });
  });

  it('should use constraintName provided for composite fk constraints when provided', async () => {
    const User = sequelize.define('User', {
      userId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      tenantId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      username: DataTypes.STRING,
    });
    const Address = sequelize.define('Address', {
      addressId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
    });
    Address.belongsTo(User, {
      foreignKey: {
        keys: ['userId', 'tenantId'],
        constraintName: 'tribute_to_the_best_constraint_in_the_world',
      },
    });

    await sequelize.sync({ alter: true });
    const constraints = await sequelize.queryInterface.showConstraints(Address.getTableName(), {
      constraintType: 'FOREIGN KEY',
    });
    const constraint = constraints.find(
      c =>
        c.constraintType === 'FOREIGN KEY' &&
        c.constraintName === 'tribute_to_the_best_constraint_in_the_world',
    );
    expect(constraint?.columnNames).to.deep.eq(['userId', 'tenantId']);
    expect(constraint?.referencedColumnNames).to.deep.eq(['userId', 'tenantId']);
    expect(constraint?.referencedTableName).to.eq('Users');
  });

  it('should properly add composite fk constraint using shorthand when columns are equal', async () => {
    const User = sequelize.define('User', {
      userId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      tenantId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      username: DataTypes.STRING,
    });
    const Address = sequelize.define('Address', {
      addressId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
    });
    Address.belongsTo(User, { foreignKey: { keys: ['userId', 'tenantId'] } });

    await sequelize.sync({ alter: true });
    const constraints = await sequelize.queryInterface.showConstraints(Address.getTableName(), {
      constraintType: 'FOREIGN KEY',
    });
    const constraint = constraints.find(
      c =>
        c.constraintType === 'FOREIGN KEY' && c.constraintName === 'Addresses_userId_tenantId_fkey',
    );
    expect(constraint?.columnNames).to.deep.eq(['userId', 'tenantId']);
    expect(constraint?.referencedColumnNames).to.deep.eq(['userId', 'tenantId']);
    expect(constraint?.referencedTableName).to.eq('Users');
  });

  it('should honor explicit onDelete/onUpdate for composite fk constraints instead of defaulting to SET NULL', async () => {
    const User = sequelize.define('User', {
      userId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      tenantId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      username: DataTypes.STRING,
    });
    const Address = sequelize.define('Address', {
      addressId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
    });
    Address.belongsTo(User, {
      foreignKey: {
        keys: ['userId', 'tenantId'],
        allowNull: true,
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
    });

    await sequelize.sync({ alter: true });
    const constraints = await sequelize.queryInterface.showConstraints(Address.getTableName(), {
      constraintType: 'FOREIGN KEY',
    });
    const constraint = constraints.find(
      c =>
        c.constraintType === 'FOREIGN KEY' && c.constraintName === 'Addresses_userId_tenantId_fkey',
    );
    expect(constraint?.deleteAction).to.eq('CASCADE');
    if (sequelize.dialect.supports.constraints.onUpdate) {
      expect(constraint?.updateAction).to.eq('CASCADE');
    }
  });

  it('should properly add composite fk constraint using full name when columns are not equal', async () => {
    const User = sequelize.define('User', {
      userId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      tenantId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      username: DataTypes.STRING,
    });
    const Address = sequelize.define('Address', {
      addressId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
    });
    Address.belongsTo(User, {
      foreignKey: {
        keys: [
          { sourceKey: 'addressUserId', targetKey: 'userId' },
          { sourceKey: 'customerId', targetKey: 'tenantId' },
        ],
      },
    });

    await sequelize.sync({ alter: true });
    const constraints = await sequelize.queryInterface.showConstraints(Address.getTableName(), {
      constraintType: 'FOREIGN KEY',
    });
    const constraint = constraints.find(
      c =>
        c.constraintType === 'FOREIGN KEY' &&
        c.constraintName === 'Addresses_addressUserId_customerId_Users_userId_tenantId_fkey',
    );
    expect(constraint?.columnNames).to.deep.eq(['addressUserId', 'customerId']);
    expect(constraint?.referencedColumnNames).to.deep.eq(['userId', 'tenantId']);
    expect(constraint?.referencedTableName).to.eq('Users');
  });

  it('should properly alter tables when there are composite foreign keys', async () => {
    const User = sequelize.define('User', {
      userId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      tenantId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      username: DataTypes.STRING,
    });
    const Address = sequelize.define('Address', {
      addressId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
    });
    Address.belongsTo(User, { foreignKey: { keys: ['userId', 'tenantId'] } });

    await sequelize.sync({ alter: true });
    await sequelize.sync({ alter: true });
    const constraints = await sequelize.queryInterface.showConstraints(
      Address.modelDefinition.table.tableName,
    );
    const constraint = constraints.find(
      c =>
        c.constraintType === 'FOREIGN KEY' && c.constraintName === 'Addresses_userId_tenantId_fkey',
    );
    expect(constraint).to.exist;
  });

  it('should create composite foreign key constraint even if table has alias', async () => {
    const User = sequelize.define('User', {
      userId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      tenantId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
      username: DataTypes.STRING,
    });
    const Address = sequelize.define('Address', {
      addressId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
    });
    Address.belongsTo(User, { foreignKey: { keys: ['userId', 'tenantId'] }, as: 'SuperUser' });

    await sequelize.sync({ alter: true });
    await sequelize.sync({ alter: true });
    const constraints = await sequelize.queryInterface.showConstraints(
      Address.modelDefinition.table.tableName,
    );
    const constraint = constraints.find(
      c =>
        c.constraintType === 'FOREIGN KEY' && c.constraintName === 'Addresses_userId_tenantId_fkey',
    );
    expect(constraint).to.exist;
  });

  it('should create composite foreign key constraint if table has no primary key but unique constraint exists', async () => {
    const User = sequelize.define(
      'User',
      {
        userId: {
          type: DataTypes.INTEGER,
        },
        tenantId: {
          type: DataTypes.INTEGER,
        },
        username: {
          type: DataTypes.STRING,
        },
      },
      {
        noPrimaryKey: true,
        indexes: [
          {
            unique: true,
            fields: ['userId', 'tenantId'],
          },
        ],
      },
    );
    const Address = sequelize.define('Address', {
      addressId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
    });
    Address.belongsTo(User, { foreignKey: { keys: ['userId', 'tenantId'] } });

    await sequelize.sync({ alter: true });
    const constraints = await sequelize.queryInterface.showConstraints(Address.getTableName());
    const constraint = constraints.find(
      c =>
        c.constraintType === 'FOREIGN KEY' && c.constraintName === 'Addresses_userId_tenantId_fkey',
    );
    expect(constraint).to.exist;
  });

  it('should fail to create composite foreign key constraint if table has no primary key nor unique constraint', async () => {
    const User = sequelize.define('User', {
      userId: {
        type: DataTypes.INTEGER,
      },
      tenantId: {
        type: DataTypes.INTEGER,
      },
      username: {
        type: DataTypes.STRING,
      },
    });
    const Address = sequelize.define(
      'Address',
      {
        addressId: {
          type: DataTypes.INTEGER,
          primaryKey: true,
        },
      },
      {
        noPrimaryKey: true,
      },
    );
    Address.belongsTo(User, { foreignKey: { keys: ['userId', 'tenantId'] } });
    await expect(sequelize.sync({ alter: true })).to.eventually.be.rejected;
  });

  it('should create composite foreign key constraint if fields are not primary key but unique constraint exists', async () => {
    const User = sequelize.define(
      'User',
      {
        userId: {
          type: DataTypes.INTEGER,
        },
        tenantId: {
          type: DataTypes.INTEGER,
        },
        username: {
          type: DataTypes.STRING,
          primaryKey: true,
        },
      },
      {
        indexes: [
          {
            unique: true,
            fields: ['userId', 'tenantId'],
          },
        ],
      },
    );
    const Address = sequelize.define('Address', {
      addressId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },
    });
    Address.belongsTo(User, { foreignKey: { keys: ['userId', 'tenantId'] } });

    await sequelize.sync({ alter: true });
    const constraints = await sequelize.queryInterface.showConstraints(Address.getTableName());
    const constraint = constraints.find(
      c =>
        c.constraintType === 'FOREIGN KEY' && c.constraintName === 'Addresses_userId_tenantId_fkey',
    );
    expect(constraint).to.exist;
  });

  it('creates one unique index for unique:true column', async () => {
    const User = sequelize.define('testSync', {
      email: {
        type: DataTypes.STRING,
        unique: true,
      },
    });

    await User.sync({ force: true });

    const syncResults = await getNonPrimaryIndexes(User);
    expect(syncResults).to.have.length(1);
    expect(syncResults[0].name).to.eq('test_syncs_email_unique');
    expect(getIndexFields(syncResults[0])).to.deep.eq(['email']);

    await User.sync({ alter: true });

    const alterResults = await getNonPrimaryIndexes(User);
    expect(alterResults).to.deep.eq(
      syncResults,
      '"alter" should not create new indexes if they already exist.',
    );
  });

  // https://github.com/sequelize/sequelize/issues/17978
  it('does not add duplicate unique keys when { alter: true } is used repeatedly', async () => {
    const User = sequelize.define(
      'User',
      {
        name: {
          type: DataTypes.STRING(30),
          allowNull: false,
          unique: true,
        },
      },
      { timestamps: false },
    );

    await User.sync({ force: true });
    await User.sync({ alter: true });
    await User.sync({ alter: true });

    const uniqueIndexes = (await getNonPrimaryIndexes(User)).filter(
      index => index.unique && isEqual(getIndexFields(index), ['name']),
    );
    expect(uniqueIndexes).to.have.length(1);

    const uniqueConstraints = (
      await sequelize.queryInterface.showConstraints(User, { constraintType: 'UNIQUE' })
    ).filter(constraint => isEqual(constraint.columnNames, ['name']));
    expect(uniqueConstraints).to.have.length.at.most(1);

    await User.create({ name: 'a' });
    await expect(User.create({ name: 'a' })).to.be.rejectedWith(UniqueConstraintError);
  });

  it('creates one unique index per unique:true columns, and per entry in options.indexes', async () => {
    const User = sequelize.define(
      'testSync',
      {
        email: {
          type: DataTypes.STRING,
          unique: true,
        },
        phone: {
          type: DataTypes.STRING,
          unique: true,
        },
      },
      {
        timestamps: false,
        indexes: [{ name: 'wow_my_index', fields: ['email', 'phone'], unique: true }],
      },
    );

    await User.sync({ force: true });

    const syncResults = await getNonPrimaryIndexes(User);
    syncResults.sort((a, b) => a.name.localeCompare(b.name));

    expect(syncResults).to.have.length(3);
    expect(syncResults[0].name).to.eq('test_syncs_email_unique');
    expect(getIndexFields(syncResults[0])).to.deep.eq(['email']);
    expect(syncResults[0].unique).to.eq(true, 'index should be unique');

    expect(syncResults[1].name).to.eq('test_syncs_phone_unique');
    expect(getIndexFields(syncResults[1])).to.deep.eq(['phone']);
    expect(syncResults[1].unique).to.eq(true, 'index should be unique');

    expect(syncResults[2].name).to.eq('wow_my_index');
    expect(getIndexFields(syncResults[2])).to.deep.eq(['email', 'phone']);
    expect(syncResults[2].unique).to.eq(true, 'index should be unique');

    await User.sync({ alter: true });

    const alterResults = await getNonPrimaryIndexes(User);
    expect(syncResults).to.deep.eq(
      alterResults,
      '"alter" should not create new indexes if they already exist.',
    );
  });

  it('creates one unique index per unique:name column (1 column)', async () => {
    const User = sequelize.define('testSync', {
      email: {
        type: DataTypes.STRING,
        unique: 'wow_my_index',
      },
    });

    await User.sync({ force: true });

    const syncResults = await getNonPrimaryIndexes(User);

    expect(syncResults).to.have.length(1);
    expect(syncResults[0].name).to.eq('wow_my_index');
    expect(getIndexFields(syncResults[0])).to.deep.eq(['email']);
    expect(syncResults[0].unique).to.eq(true, 'index should be unique');

    await User.sync({ alter: true });

    const alterResults = await getNonPrimaryIndexes(User);
    expect(syncResults).to.deep.eq(
      alterResults,
      '"alter" should not create new indexes if they already exist.',
    );
  });

  it('creates one unique index per unique:name column (multiple columns)', async () => {
    const User = sequelize.define('testSync', {
      email: {
        type: DataTypes.STRING,
        unique: 'wow_my_index',
      },
      phone: {
        type: DataTypes.STRING,
        unique: 'wow_my_index',
      },
    });

    await User.sync({ force: true });

    const syncResults = await getNonPrimaryIndexes(User);

    expect(syncResults).to.have.length(1);
    expect(syncResults[0].name).to.eq('wow_my_index');
    expect(getIndexFields(syncResults[0])).to.deep.eq(['email', 'phone']);
    expect(syncResults[0].unique).to.eq(true, 'index should be unique');

    await User.sync({ alter: true });

    const alterResults = await getNonPrimaryIndexes(User);
    expect(syncResults).to.deep.eq(
      alterResults,
      '"alter" should not create new indexes if they already exist.',
    );
  });

  it('throws if a name collision occurs between two indexes', async () => {
    expect(() => {
      sequelize.define(
        'testSync',
        {
          email: {
            type: DataTypes.STRING,
            unique: true,
          },
        },
        {
          timestamps: false,
          indexes: [{ fields: ['email'], unique: true }],
        },
      );
    }).to.throwWithCause('Sequelize tried to give the name "test_syncs_email_unique" to index');
  });

  it('adds missing unique indexes to existing tables (unique attribute option)', async () => {
    const User1 = sequelize.define(
      'User',
      {
        email: {
          type: DataTypes.STRING,
        },
      },
      { timestamps: false },
    );

    // create without the unique index
    await User1.sync({ force: true });

    // replace model (to emulate code changes)
    const User2 = sequelize.define(
      'User',
      {
        email: {
          type: DataTypes.STRING,
          unique: true,
        },
      },
      { timestamps: false },
    );

    const out1 = await getNonPrimaryIndexes(User1);
    expect(out1).to.have.length(0);

    // alter to add the unique index
    await User2.sync({ alter: true });

    const out2 = await getNonPrimaryIndexes(User1);

    expect(out2).to.have.length(1);
    expect(out2[0].name).to.eq('users_email_unique');
    expect(getIndexFields(out2[0])).to.deep.eq(['email']);
    expect(out2[0].unique).to.eq(true, 'index should be unique');
  });

  it('adds missing unique indexes to existing tables (index option)', async () => {
    const User1 = sequelize.define(
      'User',
      {
        email: {
          type: DataTypes.STRING,
        },
      },
      { timestamps: false },
    );

    // create without the unique index
    await User1.sync({ force: true });

    // replace model (to emulate code changes)
    const User2 = sequelize.define(
      'User',
      {
        email: {
          type: DataTypes.STRING,
        },
      },
      {
        timestamps: false,
        indexes: [{ fields: ['email'], unique: true }],
      },
    );

    const out1 = await getNonPrimaryIndexes(User1);
    expect(out1).to.have.length(0);

    // alter to add the unique index
    await User2.sync({ alter: true });

    const out2 = await getNonPrimaryIndexes(User1);
    expect(out2).to.have.length(1);
    expect(out2[0].name).to.eq('users_email_unique');
    expect(getIndexFields(out2[0])).to.deep.eq(['email']);
    expect(out2[0].unique).to.eq(true, 'index should be unique');
  });

  it('adds missing non-unique indexes to existing tables (index option)', async () => {
    const User1 = sequelize.define(
      'User',
      {
        email: {
          type: DataTypes.STRING,
        },
      },
      { timestamps: false },
    );

    // create without the unique index
    await User1.sync({ force: true });

    // replace model (to emulate code changes)
    const User2 = sequelize.define(
      'User',
      {
        email: {
          type: DataTypes.STRING,
        },
      },
      {
        timestamps: false,
        indexes: [{ fields: ['email'] }],
      },
    );

    const out1 = await getNonPrimaryIndexes(User1);
    expect(out1).to.have.length(0);

    // alter to add the unique index
    await User2.sync({ alter: true });

    const out2 = await getNonPrimaryIndexes(User1);
    expect(out2).to.have.length(1);
    expect(out2[0].name).to.eq('users_email');
    expect(getIndexFields(out2[0])).to.deep.eq(['email']);
    expect(out2[0].unique).to.eq(false, 'index should not be unique');
  });

  // https://github.com/sequelize/sequelize/issues/15888
  it('does not add missing indexes to existing tables when { alter: true } is not used', async () => {
    const User1 = sequelize.define(
      'User',
      {
        email: {
          type: DataTypes.STRING,
        },
      },
      { timestamps: false },
    );

    // create without the index
    await User1.sync({ force: true });

    // replace model (to emulate code changes)
    const User2 = sequelize.define(
      'User',
      {
        email: {
          type: DataTypes.STRING,
        },
      },
      {
        timestamps: false,
        indexes: [{ fields: ['email'] }],
      },
    );

    // sync without alter does not add the missing index
    await User2.sync();

    const out1 = await getNonPrimaryIndexes(User1);
    expect(out1).to.have.length(0);

    // but alter does
    await User2.sync({ alter: true });

    const out2 = await getNonPrimaryIndexes(User1);
    expect(out2).to.have.length(1);
    expect(out2[0].name).to.eq('users_email');
    expect(getIndexFields(out2[0])).to.deep.eq(['email']);
    expect(out2[0].unique).to.eq(false, 'index should not be unique');
  });

  it('adds missing unique columns to existing tables', async () => {
    const User1 = sequelize.define('User', {}, { timestamps: false });

    // create without the unique index
    await User1.sync({ force: true });
    await User1.create({ id: 1 });

    const out1 = await getNonPrimaryIndexes(User1);
    expect(out1).to.have.length(0);

    // replace model (to emulate code changes)
    const User2 = sequelize.define(
      'User',
      {
        email: {
          type: DataTypes.STRING,
          unique: true,
        },
      },
      {
        timestamps: false,
      },
    );

    // alter to add the unique index
    await User2.sync({ alter: true });

    // db2 had a bug which re-created the table in some circumstances.
    // this ensures the table is not recreated, but altered.
    const existingData = await User2.findAll();
    expect(existingData).to.have.length(1);

    const out2 = await getNonPrimaryIndexes(User1);
    expect(out2).to.have.length(1);
    expect(out2[0].name).to.eq('users_email_unique');
    expect(getIndexFields(out2[0])).to.deep.eq(['email']);
    expect(out2[0].unique).to.eq(true, 'index should not be unique');
  });

  const SCHEMA_ONE = 'schema_one';
  const SCHEMA_TWO = 'schema_two';

  if (sequelize.dialect.supports.schemas) {
    it('can create two identically named indexes in different schemas', async () => {
      await Promise.all([sequelize.createSchema(SCHEMA_ONE), sequelize.createSchema(SCHEMA_TWO)]);

      const User = sequelize.define(
        'User1',
        {
          name: DataTypes.STRING,
        },
        {
          schema: SCHEMA_ONE,
          indexes: [
            {
              name: 'test_slug_idx',
              fields: ['name'],
            },
          ],
        },
      );

      const Task = sequelize.define(
        'Task2',
        {
          name: DataTypes.STRING,
        },
        {
          schema: SCHEMA_TWO,
          indexes: [
            {
              name: 'test_slug_idx',
              fields: ['name'],
            },
          ],
        },
      );

      await User.sync({ force: true });
      await Task.sync({ force: true });

      const [userIndexes, taskIndexes] = await Promise.all([
        getNonPrimaryIndexes(User),
        getNonPrimaryIndexes(Task),
      ]);

      expect(userIndexes).to.have.length(1);
      expect(taskIndexes).to.have.length(1);

      expect(userIndexes[0].name).to.eq('test_slug_idx');
      expect(taskIndexes[0].name).to.eq('test_slug_idx');
    });

    it('supports creating two identically named tables in different schemas', async () => {
      await sequelize.queryInterface.createSchema('custom_schema');

      const Model1 = sequelize.define(
        'A1',
        {},
        { schema: 'custom_schema', tableName: 'a', timestamps: false },
      );
      const Model2 = sequelize.define('A2', {}, { tableName: 'a', timestamps: false });

      await sequelize.sync({ force: true });

      await Model1.create({ id: 1 });
      await Model2.create({ id: 2 });
    });

    it('creates composite foreign key constraints on the table in the schema of the model', async () => {
      await sequelize.createSchema(SCHEMA_ONE);

      const User = sequelize.define(
        'FkUser',
        {
          userId: { type: DataTypes.INTEGER, primaryKey: true, field: 'user_id' },
          tenantId: { type: DataTypes.INTEGER, primaryKey: true, field: 'tenant_id' },
        },
        { schema: SCHEMA_ONE },
      );
      const Address = sequelize.define(
        'FkAddress',
        {
          addressId: { type: DataTypes.INTEGER, primaryKey: true },
        },
        { schema: SCHEMA_ONE },
      );
      Address.belongsTo(User, { foreignKey: { keys: ['userId', 'tenantId'] } });

      await sequelize.sync({ force: true });

      const constraints = await sequelize.queryInterface.showConstraints(Address.getTableName(), {
        constraintType: 'FOREIGN KEY',
      });
      const constraint = constraints.find(c => c.constraintName.endsWith('_userId_tenantId_fkey'));

      expect(constraint).to.exist;
      expect(constraint?.columnNames).to.have.members(['userId', 'tenantId']);
      expect(constraint?.referencedColumnNames).to.have.members(['user_id', 'tenant_id']);
    });
  }

  it('defaults to schema provided to sync() for references #11276', async function () {
    if (!sequelize.dialect.supports.schemas) {
      return;
    }

    await Promise.all([sequelize.createSchema(SCHEMA_ONE), sequelize.createSchema(SCHEMA_TWO)]);

    const User = this.sequelize.define('UserXYZ', {
      uid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
    });
    const Task = this.sequelize.define('TaskXYZ', {});

    Task.belongsTo(User);

    // TODO: do we really want to keep this? Shouldn't model schemas be defined and fixed?
    await User.sync({ force: true, schema: SCHEMA_ONE });
    await Task.sync({ force: true, schema: SCHEMA_ONE });
    const user0 = await User.withSchema(SCHEMA_ONE).create({});
    const task = await Task.withSchema(SCHEMA_ONE).create({});
    await task.setUserXYZ(user0);

    // TODO: do we really want to keep this? Shouldn't model schemas be defined and fixed?
    const user = await task.getUserXYZ({ schema: SCHEMA_ONE });
    expect(user).to.be.ok;
  });

  it('supports creating tables with cyclic associations', async () => {
    const A = sequelize.define('A', {}, { timestamps: false });
    const B = sequelize.define('B', {}, { timestamps: false });

    // mssql refuses cyclic references unless ON DELETE and ON UPDATE is set to NO ACTION
    const mssqlConstraints =
      dialect === 'mssql' ? ({ onDelete: 'NO ACTION', onUpdate: 'NO ACTION' } as const) : null;

    // These models both have a foreign key that references the other model.
    // Sequelize should be able to create them.
    A.belongsTo(B, { foreignKey: { allowNull: false, ...mssqlConstraints } });
    B.belongsTo(A, { foreignKey: { allowNull: false, ...mssqlConstraints } });

    await sequelize.sync();

    const [aFks, bFks] = await Promise.all([
      sequelize.queryInterface.showConstraints(A, { constraintType: 'FOREIGN KEY' }),
      sequelize.queryInterface.showConstraints(B, { constraintType: 'FOREIGN KEY' }),
    ]);

    expect(aFks.length).to.eq(1);
    expect(aFks[0].referencedTableName).to.eq('Bs');
    expect(aFks[0].referencedColumnNames).to.deep.eq(['id']);
    expect(aFks[0].columnNames).to.deep.eq(['bId']);

    expect(bFks.length).to.eq(1);
    expect(bFks[0].referencedTableName).to.eq('As');
    expect(bFks[0].referencedColumnNames).to.deep.eq(['id']);
    expect(bFks[0].columnNames).to.deep.eq(['aId']);
  });

  describe('with cyclic associations', () => {
    // mssql refuses cyclic references unless ON DELETE and ON UPDATE is set to NO ACTION
    const noAction =
      dialect === 'mssql' ? ({ onDelete: 'NO ACTION', onUpdate: 'NO ACTION' } as const) : null;

    function defineCyclicModels(attributes?: any) {
      const User = sequelize.define('User', { ...attributes }, { timestamps: false });
      const Team = sequelize.define('Team', {}, { timestamps: false });

      User.belongsTo(Team, { as: 'mainTeam', foreignKey: { name: 'mainTeamId', ...noAction } });
      Team.belongsTo(User, { as: 'owner', foreignKey: { name: 'ownerId', ...noAction } });

      return { User, Team };
    }

    async function getForeignKeyColumns(model: any) {
      const constraints = await sequelize.queryInterface.showConstraints(model, {
        constraintType: 'FOREIGN KEY',
      });

      return constraints
        .flatMap(constraint => constraint.columnNames ?? [])
        .sort((a, b) => a.localeCompare(b));
    }

    it('keeps columns that are not in the model if alter is not set', async () => {
      const { User: OldUser } = defineCyclicModels({ legacy: DataTypes.STRING });
      await sequelize.sync();
      await OldUser.create({ legacy: 'value' });

      const { Team, User } = defineCyclicModels();
      await sequelize.sync();

      expect(await sequelize.queryInterface.describeTable(User)).to.have.property('legacy');
      expect(await getForeignKeyColumns(User)).to.deep.eq(['mainTeamId']);
      expect(await getForeignKeyColumns(Team)).to.deep.eq(['ownerId']);
    });

    it('respects the drop option of alter', async () => {
      defineCyclicModels({ legacy: DataTypes.STRING });
      await sequelize.sync();

      const { User } = defineCyclicModels({ added: DataTypes.STRING });
      await sequelize.sync({ alter: { drop: false } });

      const columns = await sequelize.queryInterface.describeTable(User);
      expect(columns).to.have.property('legacy');
      expect(columns).to.have.property('added');
    });

    it('alters existing tables if alter is true', async () => {
      // db2 refuses a foreign key to a table that lost a column, until that table is reorganized
      defineCyclicModels(dialect === 'db2' ? {} : { legacy: DataTypes.STRING });
      await sequelize.sync();

      const { Team, User } = defineCyclicModels({ added: DataTypes.STRING });
      await sequelize.sync({ alter: true });

      const columns = await sequelize.queryInterface.describeTable(User);
      expect(columns).not.to.have.property('legacy');
      expect(columns).to.have.property('added');
      expect(await getForeignKeyColumns(User)).to.deep.eq(['mainTeamId']);
      expect(await getForeignKeyColumns(Team)).to.deep.eq(['ownerId']);
    });

    it('can add a column that references a new table', async () => {
      sequelize.define('User', {}, { timestamps: false });
      await sequelize.sync();

      const { Team, User } = defineCyclicModels();
      await sequelize.sync({ alter: true });

      expect(await getForeignKeyColumns(User)).to.deep.eq(['mainTeamId']);
      expect(await getForeignKeyColumns(Team)).to.deep.eq(['ownerId']);
    });

    it('adds foreign keys to primary key columns', async () => {
      const { Team, User } = defineCyclicModels();
      const Membership = sequelize.define('Membership', {}, { timestamps: false });
      User.belongsToMany(Team, {
        through: Membership,
        foreignKey: 'userId',
        otherKey: 'teamId',
      });

      await sequelize.sync();

      expect(await getForeignKeyColumns(Membership)).to.deep.eq(['teamId', 'userId']);
    });

    it('supports a many-to-many association of a model with itself', async () => {
      const { User } = defineCyclicModels();
      const Friendship = sequelize.define('Friendship', {}, { timestamps: false });
      User.belongsToMany(User, {
        as: 'friends',
        inverse: { as: 'friendOf' },
        through: Friendship,
        foreignKey: 'userId',
        otherKey: 'friendId',
      });

      await sequelize.sync();

      expect(await getForeignKeyColumns(Friendship)).to.deep.eq(['friendId', 'userId']);
    });

    it('ignores the other options of columns with a foreign key', async () => {
      const { Team } = defineCyclicModels();
      const Settings = sequelize.define(
        'Settings',
        {
          name: { type: DataTypes.STRING, primaryKey: true },
          teamId: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            defaultValue: 1,
            columnName: 'team_id',
            references: { model: Team, key: 'id' },
            ...noAction,
          },
          virtualTeamId: {
            type: DataTypes.VIRTUAL,
            references: { model: Team, key: 'id' },
          },
        },
        { timestamps: false },
      );

      await sequelize.sync();

      expect(await getForeignKeyColumns(Settings)).to.deep.eq(['team_id']);
    });

    it('supports a cascading foreign key to the same table', async () => {
      const { User } = defineCyclicModels();
      User.belongsTo(User, {
        as: 'manager',
        foreignKey: { name: 'managerId', onDelete: 'CASCADE' },
      });

      await sequelize.sync();

      expect(await getForeignKeyColumns(User)).to.deep.eq(['mainTeamId', 'managerId']);
    });

    if (sequelize.dialect.supports.searchPath) {
      it('does not add foreign keys again if the search path contains the tables', async () => {
        await sequelize.createSchema('tenant');
        const tenantSequelize = createSingleTestSequelizeInstance({ prependSearchPath: true });
        const User = tenantSequelize.define('User', {}, { timestamps: false });
        const Team = tenantSequelize.define('Team', {}, { timestamps: false });
        User.belongsTo(Team, { as: 'mainTeam', foreignKey: 'mainTeamId' });
        Team.belongsTo(User, { as: 'owner', foreignKey: 'ownerId' });

        await tenantSequelize.sync({ searchPath: 'tenant' });
        await tenantSequelize.sync({ searchPath: 'tenant' });

        const table = { tableName: User.table.tableName, schema: 'tenant' };
        expect(await getForeignKeyColumns(table)).to.deep.eq(['mainTeamId']);
      });
    }

    it('runs each sync hook once and returns the instance', async () => {
      const { User } = defineCyclicModels();
      const hooks = {
        beforeSync: sinon.spy(),
        afterSync: sinon.spy(),
        afterBulkSync: sinon.spy(),
      };

      User.hooks.addListener('beforeSync', hooks.beforeSync);
      User.hooks.addListener('afterSync', hooks.afterSync);
      const removeListener = sequelize.hooks.addListener('afterBulkSync', hooks.afterBulkSync);

      try {
        expect(await sequelize.sync()).to.eq(sequelize);
      } finally {
        removeListener();
      }

      expect(hooks.beforeSync).to.have.been.calledOnce;
      expect(hooks.afterSync).to.have.been.calledOnce;
      expect(hooks.afterBulkSync).to.have.been.calledOnce;
    });
  });

  // TODO: sqlite3's foreign_key_list pragma does not return the DEFERRABLE status of the column
  //  so sync({ alter: true }) cannot know whether the column must be updated.
  //  so for now, deferrable constraints is disabled for sqlite3 (as it's only used in tests)
  if (sequelize.dialect.supports.constraints.deferrable) {
    it('updates the deferrable property of a foreign key', async () => {
      const A = sequelize.define('A', {
        BId: {
          type: DataTypes.INTEGER,
          references: {
            deferrable: Deferrable.INITIALLY_IMMEDIATE,
          },
        },
      });
      const B = sequelize.define('B');

      A.belongsTo(B);

      await sequelize.sync();

      const aFks = await sequelize.queryInterface.showConstraints(A, {
        constraintType: 'FOREIGN KEY',
      });

      expect(aFks).to.have.length(1);
      expect(aFks[0].deferrable).to.eq(Deferrable.INITIALLY_IMMEDIATE);

      (A.modelDefinition.rawAttributes.bId.references as any).deferrable =
        Deferrable.INITIALLY_DEFERRED;
      A.modelDefinition.refreshAttributes();
      await sequelize.sync({ alter: true });

      const aFks2 = await sequelize.queryInterface.showConstraints(A, {
        constraintType: 'FOREIGN KEY',
      });

      expect(aFks2).to.have.length(1);
      expect(aFks2[0].deferrable).to.eq(Deferrable.INITIALLY_DEFERRED);
    });
  }

  if (sequelize.dialect.supports.schemas) {
    it('should not recreate a foreign key if it already exists when { alter: true } is used with a custom schema', async () => {
      const schema = 'test';
      await sequelize.createSchema(schema);

      const User = sequelize.define('User', {}, { schema });
      const BelongsToUser = sequelize.define('BelongsToUser', {}, { schema });
      BelongsToUser.belongsTo(User, { targetKey: 'id', foreignKey: { allowNull: false } });
      await sequelize.sync({ alter: true });
      await sequelize.sync({ alter: true });

      const results = await sequelize.queryInterface.showConstraints(BelongsToUser, {
        constraintType: 'FOREIGN KEY',
      });
      expect(results).to.have.length(1);
    });

    it('should not recreate a foreign key if it already exists when { alter: true } is used with a custom schema (reference attribute is a Model)', async () => {
      const schema = 'test';
      await sequelize.createSchema(schema);

      class User extends Model {}

      class BelongsToUser extends Model {}

      User.init({}, { sequelize, schema });
      BelongsToUser.init(
        {
          user_id: {
            type: DataTypes.INTEGER,
            references: {
              model: User,
              key: 'id',
            },
          },
        },
        { sequelize, schema },
      );
      await sequelize.sync({ alter: true });
      await sequelize.sync({ alter: true });
      const results = await sequelize.queryInterface.showConstraints(BelongsToUser, {
        constraintType: 'FOREIGN KEY',
      });
      expect(results).to.have.length(1);
    });
  }

  // TODO add support for db2 and mssql dialects
  if (dialect !== 'db2' && dialect !== 'mssql') {
    it('does not recreate existing enums (#7649)', async () => {
      sequelize.define('Media', {
        type: DataTypes.ENUM(['video', 'audio']),
      });
      await sequelize.sync({ alter: true });
      sequelize.define('Media', {
        type: DataTypes.ENUM(['image', 'video', 'audio']),
      });
      await sequelize.sync({ alter: true });
    });
  }
});

async function getNonPrimaryIndexes(model: any) {
  return (await sequelize.queryInterface.showIndex(model.table))
    .filter(r => !r.primary)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function getIndexFields(index: any) {
  return index.fields.map((field: any) => field.attribute).sort();
}
