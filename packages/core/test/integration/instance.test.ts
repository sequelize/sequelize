import type {
  CreationOptional,
  HasManySetAssociationsMixin,
  HasOneSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes, sql, ValidationError } from '@sequelize/core';
import { expect } from 'chai';
import type { SinonFakeTimers } from 'sinon';
import validator from 'validator';
import { getTestDialect, sequelize, useFakeTimers } from './support.js';

const dialect = getTestDialect();

describe('Instance', () => {
  let clock: SinonFakeTimers;
  interface UserModel extends Model<
    InferAttributes<UserModel>,
    InferCreationAttributes<UserModel>
  > {
    id: CreationOptional<number>;
    username: string | null;
    uuidv1: CreationOptional<string | null>;
    uuidv4: CreationOptional<string | null>;
    uuidv7: CreationOptional<string | null>;
    touchedAt: CreationOptional<Date | null>;
    aNumber: number | null;
    bNumber: number | null;
    aDate: Date | null;
    validateTest: number | null;
    validateCustom: string | null;
    dateAllowNullTrue: Date | null;
    isSuperUser: CreationOptional<boolean | null>;
    createdAt: CreationOptional<Date>;
  }

  let User: ModelStatic<UserModel>;

  before(() => {
    clock = useFakeTimers();
  });

  afterEach(() => {
    clock.reset();
  });

  after(() => {
    clock.restore();
  });

  beforeEach(async () => {
    User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' | 'createdAt' }>>(
      'User',
      {
        username: { type: DataTypes.STRING },
        uuidv1: { type: DataTypes.UUID, defaultValue: sql.uuidV1 },
        uuidv4: { type: DataTypes.UUID, defaultValue: sql.uuidV4 },
        uuidv7: { type: DataTypes.UUID, defaultValue: sql.uuidV7 },
        touchedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
        aNumber: { type: DataTypes.INTEGER },
        bNumber: { type: DataTypes.INTEGER },
        aDate: { type: DataTypes.DATE },

        validateTest: {
          type: DataTypes.INTEGER,
          allowNull: true,
          validate: { isInt: true },
        },
        validateCustom: {
          type: DataTypes.STRING,
          allowNull: true,
          validate: { len: { msg: 'Length failed.', args: [1, 20] } },
        },

        dateAllowNullTrue: {
          type: DataTypes.DATE,
          allowNull: true,
        },

        isSuperUser: {
          type: DataTypes.BOOLEAN,
          defaultValue: false,
        },
      },
    );

    await User.sync({ force: true });
  });

  describe('Escaping', () => {
    it('is done properly for special characters', async () => {
      // Ideally we should test more: "\0\n\r\b\t\\\'\"\x1a"
      // But this causes sqlite to fail and exits the entire test suite immediately
      const bio = `${dialect}'"\n`; // Need to add the dialect here so in case of failure I know what DB it failed for

      const u1 = await User.create({ username: bio });
      const u2 = await User.findByPk(u1.id, { rejectOnEmpty: true });
      expect(u2.username).to.equal(bio);
    });
  });

  describe('isNewRecord', () => {
    it('returns true for non-saved objects', () => {
      const user = User.build({ username: 'user' });
      expect(user.id).to.be.null;
      expect(user.isNewRecord).to.be.ok;
    });

    it('returns false for saved objects', async () => {
      const user = await User.build({ username: 'user' }).save();
      expect(user.isNewRecord).to.not.be.ok;
    });

    it('returns false for created objects', async () => {
      const user = await User.create({ username: 'user' });
      expect(user.isNewRecord).to.not.be.ok;
    });

    it('returns false for upserted objects', async () => {
      if (!sequelize.dialect.supports.upserts) {
        return;
      }

      // adding id here so MSSQL doesn't fail. It needs a primary key to upsert
      const [user] = await User.upsert({ id: 2, username: 'user' });
      expect(user.isNewRecord).to.not.be.ok;
    });

    it('returns false for objects found by find method', async () => {
      await User.create({ username: 'user' });
      const user = await User.create({ username: 'user' });
      const user0 = await User.findByPk(user.id, { rejectOnEmpty: true });
      expect(user0.isNewRecord).to.not.be.ok;
    });

    it('returns false for objects found by findAll method', async () => {
      const users = [];

      for (let i = 0; i < 10; i++) {
        users[i] = { username: 'user' };
      }

      await User.bulkCreate(users);
      const users0 = await User.findAll();
      expect(users0).to.have.length(10);
      for (const u of users0) {
        expect(u.isNewRecord).to.not.be.ok;
      }
    });
  });

  describe('default values', () => {
    describe('uuid', () => {
      it('should store a string in uuidv1, uuidv4 and uuidv7', () => {
        const user = User.build({ username: 'a user' });
        expect(user.uuidv1).to.be.a('string');
        expect(user.uuidv4).to.be.a('string');
        expect(user.uuidv7).to.be.a('string');
      });

      it('should store a string of length 36 in uuidv1, uuidv4 and uuidv7', () => {
        const user = User.build({ username: 'a user' });
        expect(user.uuidv1).to.have.length(36);
        expect(user.uuidv4).to.have.length(36);
        expect(user.uuidv7).to.have.length(36);
      });

      it('should store a valid uuid in uuidv1, uuidv4 and uuidv7 that conforms to the UUID v1, v4 and v7 specifications', () => {
        const user = User.build({ username: 'a user' });
        expect(validator.isUUID(user.uuidv1!)).to.be.true;
        expect(validator.isUUID(user.uuidv4!, 4)).to.be.true;
        expect(validator.isUUID(user.uuidv7!, 7)).to.be.true;
      });

      it('should store a valid uuid if the multiple primary key fields used', () => {
        interface PersonModel extends Model<
          InferAttributes<PersonModel>,
          InferCreationAttributes<PersonModel>
        > {
          uuidV1: CreationOptional<string>;
          uuidV4: CreationOptional<string>;
          uuidV7: CreationOptional<string>;
        }

        const Person = sequelize.define<PersonModel>('Person', {
          uuidV1: {
            type: DataTypes.UUID,
            defaultValue: sql.uuidV1,
            primaryKey: true,
          },
          uuidV4: {
            type: DataTypes.UUID,
            defaultValue: sql.uuidV4,
            primaryKey: true,
          },
          uuidV7: {
            type: DataTypes.UUID,
            defaultValue: sql.uuidV7,
            primaryKey: true,
          },
        });

        const person = Person.build({});
        expect(person.uuidV1).to.be.ok;
        expect(person.uuidV1).to.have.length(36);

        expect(person.uuidV4).to.be.ok;
        expect(person.uuidV4).to.have.length(36);

        expect(person.uuidV7).to.be.ok;
        expect(person.uuidV7).to.have.length(36);
      });
    });
    describe('current date', () => {
      it('should store a date in touchedAt', () => {
        const user = User.build({ username: 'a user' });
        expect(user.touchedAt).to.be.instanceof(Date);
      });

      it('should store the current date in touchedAt', () => {
        clock.tick(5000);
        const user = User.build({ username: 'a user' });
        clock.restore();
        expect(Number(user.touchedAt)).to.equal(5000);
      });
    });

    describe('allowNull date', () => {
      it('should be just "null" and not Date with Invalid Date', async () => {
        await User.build({ username: 'a user' }).save();
        const user = await User.findOne({ where: { username: 'a user' }, rejectOnEmpty: true });
        expect(user.dateAllowNullTrue).to.be.null;
      });

      it('should be the same valid date when saving the date', async () => {
        const date = new Date('2018-01-01T12:12:12.000Z');
        await User.build({ username: 'a user', dateAllowNullTrue: date }).save();
        const user = await User.findOne({ where: { username: 'a user' }, rejectOnEmpty: true });
        expect(user.dateAllowNullTrue!.toISOString()).to.equal(date.toISOString());
      });
    });

    describe('super user boolean', () => {
      it('should default to false', async () => {
        await User.build({
          username: 'a user',
        }).save();

        const user = await User.findOne({
          where: {
            username: 'a user',
          },
          rejectOnEmpty: true,
        });

        expect(user.isSuperUser).to.be.false;
      });

      it('should override default when given truthy boolean', async () => {
        await User.build({
          username: 'a user',
          isSuperUser: true,
        }).save();

        const user = await User.findOne({
          where: {
            username: 'a user',
          },
          rejectOnEmpty: true,
        });

        expect(user.isSuperUser).to.be.true;
      });

      it('should throw error when given value of incorrect type', async () => {
        await expect(
          User.build({
            username: 'a user',
            // @ts-expect-error -- testing an invalid value
            isSuperUser: 'INCORRECT_VALUE_TYPE',
          }).save(),
        ).to.be.rejectedWith(ValidationError, "'INCORRECT_VALUE_TYPE' is not a valid boolean");
      });
    });
  });

  describe('complete', () => {
    it('gets triggered if an error occurs', async () => {
      // @ts-expect-error -- testing an invalid "where"
      await expect(User.findOne({ where: ['asdasdasd'] })).to.be.rejectedWith(
        Error,
        'Invalid value received for the "where" option',
      );
    });

    it('gets triggered if everything was ok', async () => {
      const result = await User.count();
      expect(result).to.equal(0);
    });
  });

  describe('findAll', () => {
    interface ParanoidUserModel extends Model<
      InferAttributes<ParanoidUserModel>,
      InferCreationAttributes<ParanoidUserModel>
    > {
      username: string | null;
      deletedAt: Date | null;
      setParanoidParent: HasOneSetAssociationMixin<ParanoidUserModel, number>;
    }

    let ParanoidUser: ModelStatic<ParanoidUserModel>;

    beforeEach(async () => {
      ParanoidUser = sequelize.define<
        ParanoidUserModel,
        InferAttributes<ParanoidUserModel, { omit: 'deletedAt' }>
      >(
        'ParanoidUser',
        {
          username: { type: DataTypes.STRING },
        },
        { paranoid: true },
      );

      ParanoidUser.hasOne(ParanoidUser, {
        as: 'paranoidParent',
        inverse: { as: 'paranoidChild' },
      });
      await ParanoidUser.sync({ force: true });
    });

    it('sql should have paranoid condition', async () => {
      await ParanoidUser.create({ username: 'cuss' });
      const users0 = await ParanoidUser.findAll();
      expect(users0).to.have.length(1);
      await users0[0].destroy();
      const users = await ParanoidUser.findAll();
      expect(users).to.have.length(0);
    });

    it('sequelize.and as where should include paranoid condition', async () => {
      await ParanoidUser.create({ username: 'cuss' });

      const users0 = await ParanoidUser.findAll({
        where: sequelize.and({
          username: 'cuss',
        }),
      });

      expect(users0).to.have.length(1);
      await users0[0].destroy();

      const users = await ParanoidUser.findAll({
        where: sequelize.and({
          username: 'cuss',
        }),
      });

      expect(users).to.have.length(0);
    });

    it('sequelize.or as where should include paranoid condition', async () => {
      await ParanoidUser.create({ username: 'cuss' });

      const users0 = await ParanoidUser.findAll({
        where: sequelize.or({
          username: 'cuss',
        }),
      });

      expect(users0).to.have.length(1);
      await users0[0].destroy();

      const users = await ParanoidUser.findAll({
        where: sequelize.or({
          username: 'cuss',
        }),
      });

      expect(users).to.have.length(0);
    });

    it('escapes a single single quotes properly in where clauses', async () => {
      await User.create({ username: "user'name" });

      const users = await User.findAll({
        where: { username: "user'name" },
      });

      expect(users.length).to.equal(1);
      expect(users[0].username).to.equal("user'name");
    });

    it('escapes two single quotes properly in where clauses', async () => {
      await User.create({ username: "user''name" });

      const users = await User.findAll({
        where: { username: "user''name" },
      });

      expect(users.length).to.equal(1);
      expect(users[0].username).to.equal("user''name");
    });

    it('returns the timestamps if no attributes have been specified', async () => {
      await User.create({ username: 'fnord' });
      const users = await User.findAll();
      expect(users[0].createdAt).to.exist;
    });

    it('does not return the timestamps if the username attribute has been specified', async () => {
      await User.create({ username: 'fnord' });
      const users = await User.findAll({ attributes: ['username'] });
      expect(users[0].createdAt).not.to.exist;
      expect(users[0].username).to.exist;
    });

    it('creates the deletedAt property, when defining paranoid as true', async () => {
      await ParanoidUser.create({ username: 'fnord' });
      const users = await ParanoidUser.findAll();
      expect(users[0].deletedAt).to.be.null;
    });

    it('destroys a record with a primary key of something other than id', async () => {
      const UserDestroy = sequelize.define('UserDestroy', {
        newId: {
          type: DataTypes.STRING,
          primaryKey: true,
        },
        email: DataTypes.STRING,
      });

      await UserDestroy.sync();
      await UserDestroy.create({ newId: '123ABC', email: 'hello' });
      const user = await UserDestroy.findOne({ where: { email: 'hello' }, rejectOnEmpty: true });

      await user.destroy();
      expect(await UserDestroy.count()).to.equal(0);
    });

    it('sets deletedAt property to a specific date when deleting an instance', async () => {
      await ParanoidUser.create({ username: 'fnord' });
      const users = await ParanoidUser.findAll();
      await users[0].destroy();
      expect(users[0].deletedAt!.getMonth).to.exist;

      const user = await users[0].reload({ paranoid: false });
      expect(user.deletedAt!.getMonth).to.exist;
    });

    it('keeps the deletedAt-attribute with value null, when running update', async () => {
      await ParanoidUser.create({ username: 'fnord' });
      const users = await ParanoidUser.findAll();
      const user = await users[0].update({ username: 'newFnord' });
      expect(user.deletedAt).not.to.exist;
    });

    it('keeps the deletedAt-attribute with value null, when updating associations', async () => {
      await ParanoidUser.create({ username: 'fnord' });
      const users = await ParanoidUser.findAll();
      const linkedUser = await ParanoidUser.create({ username: 'linkedFnord' });
      const user = await users[0].setParanoidParent(linkedUser);
      expect(user.deletedAt).not.to.exist;
    });

    it('can reuse query option objects', async () => {
      await User.create({ username: 'fnord' });
      const query = { where: { username: 'fnord' } };
      const users = await User.findAll(query);
      expect(users[0].username).to.equal('fnord');
      const users0 = await User.findAll(query);
      expect(users0[0].username).to.equal('fnord');
    });
  });

  describe('findOne', () => {
    it('can reuse query option objects', async () => {
      await User.create({ username: 'fnord' });
      const query = { where: { username: 'fnord' } };
      const user = await User.findOne(query);
      expect(user!.username).to.equal('fnord');
      const user0 = await User.findOne(query);
      expect(user0!.username).to.equal('fnord');
    });
    it('returns null for null, undefined, and unset boolean values', async () => {
      interface SettingHelperModel extends Model<
        InferAttributes<SettingHelperModel>,
        InferCreationAttributes<SettingHelperModel>
      > {
        setting_key: string | null;
        bool_value: boolean | null;
        bool_value2: boolean | null;
        bool_value3: boolean | null;
      }

      const Setting = sequelize.define<SettingHelperModel>(
        'SettingHelper',
        {
          setting_key: DataTypes.STRING,
          bool_value: { type: DataTypes.BOOLEAN, allowNull: true },
          bool_value2: { type: DataTypes.BOOLEAN, allowNull: true },
          bool_value3: { type: DataTypes.BOOLEAN, allowNull: true },
        },
        { timestamps: false },
      );

      await Setting.sync({ force: true });
      await Setting.create({ setting_key: 'test', bool_value: null, bool_value2: undefined });
      const setting = await Setting.findOne({
        where: { setting_key: 'test' },
        rejectOnEmpty: true,
      });
      expect(setting.bool_value).to.equal(null);
      expect(setting.bool_value2).to.equal(null);
      expect(setting.bool_value3).to.equal(null);
    });
  });

  describe('equals', () => {
    it('can compare records with Date field', async () => {
      const user1 = await User.create({ username: 'fnord' });
      const user2 = await User.findOne({ where: { username: 'fnord' }, rejectOnEmpty: true });
      expect(user1.equals(user2)).to.be.true;
    });

    it('does not compare the existence of associations', async () => {
      interface UserAssociationEqualsModel extends Model<
        InferAttributes<UserAssociationEqualsModel>,
        InferCreationAttributes<UserAssociationEqualsModel>
      > {
        username: string | null;
        age: number | null;
        setProjects: HasManySetAssociationsMixin<Model, number>;
      }

      const UserAssociationEqual = sequelize.define<UserAssociationEqualsModel>(
        'UserAssociationEquals',
        {
          username: DataTypes.STRING,
          age: DataTypes.INTEGER,
        },
        { timestamps: false },
      );

      const ProjectAssociationEqual = sequelize.define(
        'ProjectAssocationEquals',
        {
          title: DataTypes.STRING,
          overdue_days: DataTypes.INTEGER,
        },
        { timestamps: false },
      );

      UserAssociationEqual.hasMany(ProjectAssociationEqual, {
        as: 'Projects',
        foreignKey: 'userId',
      });
      ProjectAssociationEqual.belongsTo(UserAssociationEqual, {
        as: 'Users',
        foreignKey: 'userId',
      });

      await UserAssociationEqual.sync({ force: true });
      await ProjectAssociationEqual.sync({ force: true });
      const user1 = await UserAssociationEqual.create({ username: 'jimhalpert' });
      const project1 = await ProjectAssociationEqual.create({ title: 'A Cool Project' });
      await user1.setProjects([project1]);
      const user2 = await UserAssociationEqual.findOne({
        where: { username: 'jimhalpert' },
        include: [{ model: ProjectAssociationEqual, as: 'Projects' }],
        rejectOnEmpty: true,
      });
      const user3 = await UserAssociationEqual.create({ username: 'pambeesly' });
      expect(user1.get('Projects')).to.not.exist;
      expect(user2.get('Projects')).to.exist;
      expect(user1.equals(user2)).to.be.true;
      expect(user2.equals(user1)).to.be.true;
      expect(user1.equals(user3)).to.not.be.true;
      expect(user3.equals(user1)).to.not.be.true;
    });
  });

  describe('values', () => {
    it('returns all values', async () => {
      const CustomUser = sequelize.define(
        'UserHelper',
        {
          username: DataTypes.STRING,
        },
        { timestamps: false },
      );

      await CustomUser.sync();
      const user = CustomUser.build({ username: 'foo' });
      expect(user.get({ plain: true })).to.deep.equal({ username: 'foo', id: null });
    });
  });

  describe('isSoftDeleted', () => {
    let ParanoidUser: ModelStatic;

    beforeEach(async () => {
      ParanoidUser = sequelize.define(
        'ParanoidUser',
        {
          username: { type: DataTypes.STRING },
        },
        { paranoid: true },
      );

      await ParanoidUser.sync({ force: true });
    });

    it('should return false when model is just created', async () => {
      const user = await ParanoidUser.create({ username: 'foo' });
      expect(user.isSoftDeleted()).to.be.false;
    });

    it('returns false if user is not soft deleted', async () => {
      await ParanoidUser.create({ username: 'fnord' });
      const users = await ParanoidUser.findAll();
      expect(users[0].isSoftDeleted()).to.be.false;
    });

    it('returns true if user is soft deleted', async () => {
      await ParanoidUser.create({ username: 'fnord' });
      const users = await ParanoidUser.findAll();
      await users[0].destroy();
      expect(users[0].isSoftDeleted()).to.be.true;

      const user = await users[0].reload({ paranoid: false });
      expect(user.isSoftDeleted()).to.be.true;
    });

    it('works with custom `deletedAt` field name', async () => {
      const ParanoidUserWithCustomDeletedAt = sequelize.define(
        'ParanoidUserWithCustomDeletedAt',
        {
          username: { type: DataTypes.STRING },
        },
        {
          deletedAt: 'deletedAtThisTime',
          paranoid: true,
        },
      );

      ParanoidUserWithCustomDeletedAt.hasOne(ParanoidUser);

      await ParanoidUserWithCustomDeletedAt.sync({ force: true });
      await ParanoidUserWithCustomDeletedAt.create({ username: 'fnord' });
      const users = await ParanoidUserWithCustomDeletedAt.findAll();
      expect(users[0].isSoftDeleted()).to.be.false;

      await users[0].destroy();
      expect(users[0].isSoftDeleted()).to.be.true;

      const user = await users[0].reload({ paranoid: false });
      expect(user.isSoftDeleted()).to.be.true;
    });
  });

  describe('restore', () => {
    it('returns an error if the model is not paranoid', async () => {
      const user = await User.create({ username: 'Peter' });
      await expect(user.restore()).to.be.rejectedWith(Error, 'Model is not paranoid');
    });

    it('restores a previously deleted model', async () => {
      interface ParanoidUserModel extends Model<
        InferAttributes<ParanoidUserModel>,
        InferCreationAttributes<ParanoidUserModel>
      > {
        username: string | null;
        secretValue: string | null;
        data: string | null;
        intVal: CreationOptional<number | null>;
      }

      const ParanoidUser = sequelize.define<ParanoidUserModel>(
        'ParanoidUser',
        {
          username: DataTypes.STRING,
          secretValue: DataTypes.STRING,
          data: DataTypes.STRING,
          intVal: { type: DataTypes.INTEGER, defaultValue: 1 },
        },
        {
          paranoid: true,
        },
      );
      const data = [
        { username: 'Peter', secretValue: '42' },
        { username: 'Paul', secretValue: '43' },
        { username: 'Bob', secretValue: '44' },
      ];

      await ParanoidUser.sync({ force: true });
      await ParanoidUser.bulkCreate(data);
      const user0 = await ParanoidUser.findOne({
        where: { secretValue: '42' },
        rejectOnEmpty: true,
      });
      await user0.destroy();
      await user0.restore();
      const user = await ParanoidUser.findOne({
        where: { secretValue: '42' },
        rejectOnEmpty: true,
      });
      expect(user).to.be.ok;
      expect(user.username).to.equal('Peter');
    });

    it('supports custom deletedAt field', async () => {
      interface ParanoidUserModel extends Model<
        InferAttributes<ParanoidUserModel>,
        InferCreationAttributes<ParanoidUserModel>
      > {
        username: string | null;
        destroyTime: Date | null;
        deletedAt: Date | null;
      }

      const ParanoidUser = sequelize.define<
        ParanoidUserModel,
        InferAttributes<ParanoidUserModel, { omit: 'deletedAt' }>
      >(
        'ParanoidUser',
        {
          username: DataTypes.STRING,
          destroyTime: DataTypes.DATE,
        },
        { paranoid: true, deletedAt: 'destroyTime' },
      );

      await ParanoidUser.sync({ force: true });

      const user2 = await ParanoidUser.create({
        username: 'username',
      });

      await user2.destroy();
      expect(user2.destroyTime).to.be.ok;
      expect(user2.deletedAt).to.not.be.ok;
      await user2.restore();
      expect(user2.destroyTime).to.not.be.ok;
      const user = await ParanoidUser.findOne({
        where: { username: 'username' },
        rejectOnEmpty: true,
      });
      expect(user).to.be.ok;
      expect(user.destroyTime).to.not.be.ok;
      expect(user.deletedAt).to.not.be.ok;
    });

    it('supports custom deletedAt field name', async () => {
      interface ParanoidUserModel extends Model<
        InferAttributes<ParanoidUserModel>,
        InferCreationAttributes<ParanoidUserModel>
      > {
        username: string | null;
        deletedAt: Date | null;
      }

      const ParanoidUser = sequelize.define<ParanoidUserModel>(
        'ParanoidUser',
        {
          username: DataTypes.STRING,
          deletedAt: { type: DataTypes.DATE, field: 'deleted_at' },
        },
        { paranoid: true },
      );

      await ParanoidUser.sync({ force: true });

      const user2 = await ParanoidUser.create({
        username: 'username',
      });

      await user2.destroy();
      expect(user2.dataValues.deletedAt).to.be.ok;
      expect(user2.dataValues).to.not.have.property('deleted_at');
      await user2.restore();
      expect(user2.dataValues.deletedAt).to.not.be.ok;
      expect(user2.dataValues).to.not.have.property('deleted_at');
      const user = await ParanoidUser.findOne({
        where: { username: 'username' },
        rejectOnEmpty: true,
      });
      expect(user).to.be.ok;
      expect(user.deletedAt).to.not.be.ok;
      expect(user).to.not.have.property('deleted_at');
    });

    it('supports custom deletedAt field and database column', async () => {
      interface ParanoidUserModel extends Model<
        InferAttributes<ParanoidUserModel>,
        InferCreationAttributes<ParanoidUserModel>
      > {
        username: string | null;
        destroyTime: Date | null;
      }

      const ParanoidUser = sequelize.define<ParanoidUserModel>(
        'ParanoidUser',
        {
          username: DataTypes.STRING,
          destroyTime: { type: DataTypes.DATE, field: 'destroy_time' },
        },
        { paranoid: true, deletedAt: 'destroyTime' },
      );

      await ParanoidUser.sync({ force: true });

      const user2 = await ParanoidUser.create({
        username: 'username',
      });

      await user2.destroy();
      expect(user2.dataValues.destroyTime).to.be.ok;
      expect(user2.dataValues).to.not.have.property('deletedAt');
      expect(user2.dataValues).to.not.have.property('destroy_time');
      await user2.restore();
      expect(user2.dataValues.destroyTime).to.not.be.ok;
      expect(user2.dataValues).to.not.have.property('destroy_time');
      const user = await ParanoidUser.findOne({
        where: { username: 'username' },
        rejectOnEmpty: true,
      });
      expect(user).to.be.ok;
      expect(user.destroyTime).to.not.be.ok;
      expect(user).to.not.have.property('destroy_time');
    });

    it('supports custom default value', async () => {
      interface ParanoidUserModel extends Model<
        InferAttributes<ParanoidUserModel>,
        InferCreationAttributes<ParanoidUserModel>
      > {
        username: string | null;
        deletedAt: CreationOptional<Date | null>;
      }

      const ParanoidUser = sequelize.define<ParanoidUserModel>(
        'ParanoidUser',
        {
          username: DataTypes.STRING,
          deletedAt: { type: DataTypes.DATE, defaultValue: new Date(0) },
        },
        { paranoid: true },
      );

      await ParanoidUser.sync({ force: true });

      const user2 = await ParanoidUser.create({
        username: 'username',
      });

      await user2.destroy();
      await user2.restore();
      expect(user2.dataValues.deletedAt!.toISOString()).to.equal(new Date(0).toISOString());
      const user = await ParanoidUser.findOne({
        where: { username: 'username' },
        rejectOnEmpty: true,
      });
      expect(user).to.be.ok;
      expect(user.deletedAt!.toISOString()).to.equal(new Date(0).toISOString());
    });
  });
});
