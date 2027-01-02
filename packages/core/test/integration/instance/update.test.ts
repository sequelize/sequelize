import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes, sql, ValidationError } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import {
  createSingleTransactionalTestSequelizeInstance,
  rand,
  sequelize,
  useFakeTimers,
} from '../support.js';

describe('Model#update', () => {
  interface UserModel extends Model<
    InferAttributes<UserModel>,
    InferCreationAttributes<UserModel>
  > {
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
    validateSideEffect: unknown;
    validateSideAffected: number | null;
    dateAllowNullTrue: Date | null;
    updatedAt: CreationOptional<Date>;
  }

  let User: ModelStatic<UserModel>;

  beforeEach(async () => {
    User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'updatedAt' }>>('User', {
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
      validateSideEffect: {
        type: DataTypes.VIRTUAL,
        allowNull: true,
        validate: { isInt: true },
        set(this: Model, val) {
          this.setDataValue('validateSideEffect', val);
          this.setDataValue('validateSideAffected', val * 2);
        },
      },
      validateSideAffected: {
        type: DataTypes.INTEGER,
        allowNull: true,
        validate: { isInt: true },
      },

      dateAllowNullTrue: {
        type: DataTypes.DATE,
        allowNull: true,
      },
    });
    await User.sync({ force: true });
  });

  context('Fake Timers Suite', () => {
    let clock: sinon.SinonFakeTimers;

    before(() => {
      clock = useFakeTimers();
    });

    after(() => {
      clock.restore();
    });

    it('should update timestamps with milliseconds', async () => {
      const CustomUser = sequelize.define(
        `User${rand()}`,
        {
          name: DataTypes.STRING,
          bio: DataTypes.TEXT,
          email: DataTypes.STRING,
        },
        {
          timestamps: true,
        },
      );

      clock.tick(2100); // move the clock forward 2100 ms.

      await CustomUser.sync({ force: true });

      const user0 = await CustomUser.create({
        name: 'snafu',
        email: 'email',
      });

      const user = await user0.reload();
      expect(user.get('name')).to.equal('snafu');
      expect(user.get('email')).to.equal('email');
      const testDate = new Date();
      testDate.setTime(2100);
      expect(user.get('createdAt')).to.equalTime(testDate);
    });

    it('does not update timestamps when option "silent=true" is used', async () => {
      const user = await User.create({ username: 'user' });
      const updatedAt = user.updatedAt;

      clock.tick(1000);

      await user.update(
        {
          username: 'userman',
        },
        {
          silent: true,
        },
      );

      expect(user.updatedAt).to.equalTime(updatedAt);
    });

    it(`doesn't update primary keys or timestamps`, async () => {
      interface CustomUserModel extends Model<
        InferAttributes<CustomUserModel>,
        InferCreationAttributes<CustomUserModel>
      > {
        name: string | null;
        bio: string | null;
        identifier: string;
        createdAt: CreationOptional<Date>;
        updatedAt: CreationOptional<Date>;
      }

      const CustomUser = sequelize.define<
        CustomUserModel,
        InferAttributes<CustomUserModel, { omit: 'createdAt' | 'updatedAt' }>
      >(`User${rand()}`, {
        name: DataTypes.STRING,
        bio: DataTypes.TEXT,
        identifier: { type: DataTypes.STRING, primaryKey: true },
      });

      await CustomUser.sync({ force: true });

      const user = await CustomUser.create({
        name: 'snafu',
        identifier: 'identifier',
      });

      const oldCreatedAt = user.createdAt;
      const oldUpdatedAt = user.updatedAt;
      const oldIdentifier = user.identifier;

      clock.tick(1000);

      const user0 = await user.update({
        name: 'foobar',
        createdAt: new Date(2000, 1, 1),
        identifier: 'another identifier',
      });

      expect(new Date(user0.createdAt)).to.equalDate(new Date(oldCreatedAt));
      expect(new Date(user0.updatedAt)).to.not.equalTime(new Date(oldUpdatedAt));
      expect(user0.identifier).to.equal(oldIdentifier);
    });
  });

  if (sequelize.dialect.supports.transactions) {
    it('supports transactions', async () => {
      const customSequelize = await createSingleTransactionalTestSequelizeInstance(sequelize);
      interface CustomUserModel extends Model<
        InferAttributes<CustomUserModel>,
        InferCreationAttributes<CustomUserModel>
      > {
        username: string | null;
      }

      const CustomUser = customSequelize.define<CustomUserModel>('User', {
        username: DataTypes.STRING,
      });

      await CustomUser.sync({ force: true });
      const user = await CustomUser.create({ username: 'foo' });
      const t = await customSequelize.startUnmanagedTransaction();
      await user.update({ username: 'bar' }, { transaction: t });
      const users1 = await CustomUser.findAll();
      const users2 = await CustomUser.findAll({ transaction: t });
      expect(users1[0].username).to.equal('foo');
      expect(users2[0].username).to.equal('bar');
      await t.rollback();
    });
  }

  it('should update fields that are not specified on create', async () => {
    const CustomUser = sequelize.define(`User${rand()}`, {
      name: DataTypes.STRING,
      bio: DataTypes.TEXT,
      email: DataTypes.STRING,
    });

    await CustomUser.sync({ force: true });

    const user1 = await CustomUser.create(
      {
        name: 'snafu',
        email: 'email',
      },
      {
        fields: ['name', 'email'],
      },
    );

    const user0 = await user1.update({ bio: 'swag' });
    const user = await user0.reload();
    expect(user.get('name')).to.equal('snafu');
    expect(user.get('email')).to.equal('email');
    expect(user.get('bio')).to.equal('swag');
  });

  it('should succeed in updating when values are unchanged (without timestamps)', async () => {
    const CustomUser = sequelize.define(
      `User${rand()}`,
      {
        name: DataTypes.STRING,
        bio: DataTypes.TEXT,
        email: DataTypes.STRING,
      },
      {
        timestamps: false,
      },
    );

    await CustomUser.sync({ force: true });

    const user1 = await CustomUser.create(
      {
        name: 'snafu',
        email: 'email',
      },
      {
        fields: ['name', 'email'],
      },
    );

    const user0 = await user1.update({
      name: 'snafu',
      email: 'email',
    });

    const user = await user0.reload();
    expect(user.get('name')).to.equal('snafu');
    expect(user.get('email')).to.equal('email');
  });

  it('should only save passed attributes', async () => {
    const user = User.build();
    await user.save();
    user.set('validateTest', 5);
    expect(user.changed('validateTest')).to.be.ok;

    await user.update({
      validateCustom: '1',
    });

    expect(user.changed('validateTest')).to.be.ok;
    expect(user.validateTest).to.equal(5);
    await user.reload();
    expect(user.validateTest).to.not.be.equal(5);
  });

  it('should save attributes affected by setters', async () => {
    const user = await User.create({});
    await user.update({ validateSideEffect: 5 });
    expect(user.validateSideEffect).to.equal(5);
    await user.reload();
    expect(user.validateSideAffected).to.equal(10);
    expect(user.validateSideEffect).not.to.be.ok;
  });

  it('fails if the update was made to a new record which is not persisted', async () => {
    const Foo = sequelize.define(
      'Foo',
      {
        name: { type: DataTypes.STRING },
      },
      { noPrimaryKey: true },
    );
    await Foo.sync({ force: true });

    const instance = Foo.build({ name: 'FooBar' }, { isNewRecord: true });
    // @ts-expect-error -- testing that the first check is whether the instance is persisted
    await expect(instance.update()).to.be.rejectedWith(
      'You attempted to update an instance that is not persisted.',
    );
  });

  describe('hooks', () => {
    it('should update attributes added in hooks when default fields are used', async () => {
      const CustomUser = sequelize.define(`User${rand()}`, {
        name: DataTypes.STRING,
        bio: DataTypes.TEXT,
        email: DataTypes.STRING,
      });

      CustomUser.beforeUpdate(instance => {
        instance.set('email', 'B');
      });

      await CustomUser.sync({ force: true });

      const user0 = await CustomUser.create({
        name: 'A',
        bio: 'A',
        email: 'A',
      });

      await user0.update({
        name: 'B',
        bio: 'B',
      });

      const user = await CustomUser.findOne({ rejectOnEmpty: true });
      expect(user.get('name')).to.equal('B');
      expect(user.get('bio')).to.equal('B');
      expect(user.get('email')).to.equal('B');
    });

    it('should update attributes changed in hooks when default fields are used', async () => {
      const CustomUser = sequelize.define(`User${rand()}`, {
        name: DataTypes.STRING,
        bio: DataTypes.TEXT,
        email: DataTypes.STRING,
      });

      CustomUser.beforeUpdate(instance => {
        instance.set('email', 'C');
      });

      await CustomUser.sync({ force: true });

      const user0 = await CustomUser.create({
        name: 'A',
        bio: 'A',
        email: 'A',
      });

      await user0.update({
        name: 'B',
        bio: 'B',
        email: 'B',
      });

      const user = await CustomUser.findOne({ rejectOnEmpty: true });
      expect(user.get('name')).to.equal('B');
      expect(user.get('bio')).to.equal('B');
      expect(user.get('email')).to.equal('C');
    });

    it('should work on a model with an attribute named length', async () => {
      const Box = sequelize.define('box', {
        length: DataTypes.INTEGER,
        width: DataTypes.INTEGER,
        height: DataTypes.INTEGER,
      });

      await Box.sync({ force: true });

      const box0 = await Box.create({
        length: 1,
        width: 2,
        height: 3,
      });

      await box0.update({
        length: 4,
        width: 5,
        height: 6,
      });

      const box = await Box.findOne({ rejectOnEmpty: true });
      expect(box.get('length')).to.equal(4);
      expect(box.get('width')).to.equal(5);
      expect(box.get('height')).to.equal(6);
    });

    it('runs validation', async () => {
      const user = await User.create({ aNumber: 0 });

      // @ts-expect-error -- testing an invalid value
      const error = await expect(user.update({ validateTest: 'hello' })).to.be.rejectedWith(
        ValidationError,
      );

      expect(error).to.exist;
      expect(error).to.be.instanceof(Object);
      expect(error.get('validateTest')).to.exist;
      expect(error.get('validateTest')).to.be.instanceof(Array);
      expect(error.get('validateTest')[1]).to.exist;
      expect(error.get('validateTest')[1].message).to.equal(
        'Validation isInt on validateTest failed',
      );
    });

    it('should validate attributes added in hooks when default fields are used', async () => {
      const CustomUser = sequelize.define(`User${rand()}`, {
        name: DataTypes.STRING,
        bio: DataTypes.TEXT,
        email: {
          type: DataTypes.STRING,
          validate: {
            isEmail: true,
          },
        },
      });

      CustomUser.beforeUpdate(instance => {
        instance.set('email', 'B');
      });

      await CustomUser.sync({ force: true });

      const user0 = await CustomUser.create({
        name: 'A',
        bio: 'A',
        email: 'valid.email@gmail.com',
      });

      await expect(
        user0.update({
          name: 'B',
        }),
      ).to.be.rejectedWith(ValidationError);

      const user = await CustomUser.findOne({ rejectOnEmpty: true });
      expect(user.get('email')).to.equal('valid.email@gmail.com');
    });

    it('should validate attributes changed in hooks when default fields are used', async () => {
      const CustomUser = sequelize.define(`User${rand()}`, {
        name: DataTypes.STRING,
        bio: DataTypes.TEXT,
        email: {
          type: DataTypes.STRING,
          validate: {
            isEmail: true,
          },
        },
      });

      CustomUser.beforeUpdate(instance => {
        instance.set('email', 'B');
      });

      await CustomUser.sync({ force: true });

      const user0 = await CustomUser.create({
        name: 'A',
        bio: 'A',
        email: 'valid.email@gmail.com',
      });

      await expect(
        user0.update({
          name: 'B',
          email: 'still.valid.email@gmail.com',
        }),
      ).to.be.rejectedWith(ValidationError);

      const user = await CustomUser.findOne({ rejectOnEmpty: true });
      expect(user.get('email')).to.equal('valid.email@gmail.com');
    });
  });

  it('should not set attributes that are not specified by fields', async () => {
    const CustomUser = sequelize.define(`User${rand()}`, {
      name: DataTypes.STRING,
      bio: DataTypes.TEXT,
      email: DataTypes.STRING,
    });

    await CustomUser.sync({ force: true });

    const user0 = await CustomUser.create({
      name: 'snafu',
      email: 'email',
    });

    const user = await user0.update(
      {
        bio: 'heyo',
        email: 'heho',
      },
      {
        fields: ['bio'],
      },
    );

    expect(user.get('name')).to.equal('snafu');
    expect(user.get('email')).to.equal('email');
    expect(user.get('bio')).to.equal('heyo');
  });

  it('updates attributes in the database', async () => {
    const user = await User.create({ username: 'user' });
    expect(user.username).to.equal('user');
    const user0 = await user.update({ username: 'person' });
    expect(user0.username).to.equal('person');
  });

  it('ignores unknown attributes', async () => {
    const user = await User.create({ username: 'user' });
    // @ts-expect-error -- not an attribute of the model
    const user0 = await user.update({ username: 'person', foo: 'bar' });
    expect(user0.username).to.equal('person');
    expect(user0).to.not.have.property('foo');
  });

  it('ignores undefined attributes', async () => {
    await User.sync({ force: true });
    const user = await User.create({ username: 'user' });
    const user0 = await user.update({ username: undefined });
    expect(user0.username).to.equal('user');
  });

  // NOTE: This is a regression test for https://github.com/sequelize/sequelize/issues/12717
  it('updates attributes for model with date pk (#12717)', async () => {
    interface EventModel extends Model<
      InferAttributes<EventModel>,
      InferCreationAttributes<EventModel>
    > {
      date: Date;
      name: string | null;
    }

    const Event = sequelize.define<EventModel>('Event', {
      date: { type: DataTypes.DATE, allowNull: false, primaryKey: true },
      name: { type: DataTypes.STRING },
    });

    await Event.sync({ force: true });
    const event = await Event.create({
      date: new Date(),
      name: 'event',
    });

    expect(event.name).to.equal('event');
    await event.update({ name: 'event updated' });

    const event0 = await Event.findOne({ where: { date: event.date }, rejectOnEmpty: true });
    expect(event0.name).to.equal('event updated');
  });

  it('stores and restores null values', async () => {
    interface DownloadModel extends Model<
      InferAttributes<DownloadModel>,
      InferCreationAttributes<DownloadModel>
    > {
      startedAt: Date | null;
      canceledAt: Date | null;
      finishedAt: Date | null;
    }

    const Download = sequelize.define<DownloadModel>('download', {
      startedAt: DataTypes.DATE,
      canceledAt: DataTypes.DATE,
      finishedAt: DataTypes.DATE,
    });

    await Download.sync();

    const download = await Download.create({
      startedAt: new Date(),
    });

    expect(download.startedAt instanceof Date).to.be.true;
    expect(download.canceledAt).to.not.be.ok;
    expect(download.finishedAt).to.not.be.ok;

    const download0 = await download.update({
      canceledAt: new Date(),
    });

    expect(download0.startedAt instanceof Date).to.be.true;
    expect(download0.canceledAt instanceof Date).to.be.true;
    expect(download0.finishedAt).to.not.be.ok;

    const downloads = await Download.findAll({
      where: { finishedAt: null },
    });

    for (const foundDownload of downloads) {
      expect(foundDownload.startedAt instanceof Date).to.be.true;
      expect(foundDownload.canceledAt instanceof Date).to.be.true;
      expect(foundDownload.finishedAt).to.not.be.ok;
    }
  });

  it('should support logging', async () => {
    const spy = sinon.spy();

    const user = await User.create({});
    await user.update({ username: 'yolo' }, { logging: spy });
    expect(spy.called).to.be.ok;
  });

  it('supports falsy primary keys', async () => {
    interface BookModel extends Model<
      InferAttributes<BookModel>,
      InferCreationAttributes<BookModel>
    > {
      id: CreationOptional<number>;
      title: string | null;
    }

    const Book = sequelize.define<BookModel>('Book', {
      id: {
        type: DataTypes.INTEGER,
        // must have autoIncrement disabled, as mysql treats 0 as "generate next value"
        autoIncrement: false,
        primaryKey: true,
      },
      title: { type: DataTypes.STRING },
    });

    await Book.sync();

    const title1 = 'title 1';
    const title2 = 'title 2';

    const book1 = await Book.create({ id: 0, title: title1 });
    expect(book1.id).to.equal(0);
    expect(book1.title).to.equal(title1);

    const book2 = await Book.findByPk(0, { rejectOnEmpty: true });
    expect(book2.id).to.equal(0);
    expect(book2.title).to.equal(title1);

    await book2.update({ title: title2 });
    expect(book2.id).to.equal(0);
    expect(book2.title).to.equal(title2);
  });
});
