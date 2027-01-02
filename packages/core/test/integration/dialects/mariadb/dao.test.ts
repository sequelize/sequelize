import type { InferAttributes, InferCreationAttributes, Model, ModelStatic } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { getTestDialect, sequelize } from '../../support.js';

const dialect = getTestDialect();

describe('[MariaDB Specific] DAO', () => {
  interface UserModel extends Model<
    InferAttributes<UserModel>,
    InferCreationAttributes<UserModel>
  > {
    username: string | null;
    email: string | null;
    location: unknown;
  }

  let User: ModelStatic<UserModel>;

  if (dialect !== 'mariadb') {
    return;
  }

  beforeEach(async () => {
    User = sequelize.define<UserModel>('User', {
      username: DataTypes.STRING,
      email: DataTypes.STRING,
      location: DataTypes.GEOMETRY,
    });

    await User.sync({ force: true });
  });

  describe('integers', () => {
    describe('integer', () => {
      interface CustomUserModel extends Model<
        InferAttributes<CustomUserModel>,
        InferCreationAttributes<CustomUserModel>
      > {
        aNumber: number | null;
      }

      let CustomUser: ModelStatic<CustomUserModel>;

      beforeEach(async () => {
        CustomUser = sequelize.define<CustomUserModel>('User', {
          aNumber: DataTypes.INTEGER,
        });

        await CustomUser.sync({ force: true });
      });

      it('positive', async () => {
        const user = await CustomUser.create({ aNumber: 2_147_483_647 });
        expect(user.aNumber).to.equal(2_147_483_647);
        const _user = await CustomUser.findOne({
          where: { aNumber: 2_147_483_647 },
          rejectOnEmpty: true,
        });
        expect(_user.aNumber).to.equal(2_147_483_647);
      });

      it('negative', async () => {
        const user = await CustomUser.create({ aNumber: -2_147_483_647 });
        expect(user.aNumber).to.equal(-2_147_483_647);
        const _user = await CustomUser.findOne({
          where: { aNumber: -2_147_483_647 },
          rejectOnEmpty: true,
        });
        expect(_user.aNumber).to.equal(-2_147_483_647);
      });
    });

    describe('bigint', () => {
      interface CustomUserModel extends Model<
        InferAttributes<CustomUserModel>,
        InferCreationAttributes<CustomUserModel>
      > {
        aNumber: string | null;
      }

      let CustomUser: ModelStatic<CustomUserModel>;

      beforeEach(async () => {
        CustomUser = sequelize.define<CustomUserModel>('User', {
          aNumber: DataTypes.BIGINT,
        });

        await CustomUser.sync({ force: true });
      });

      it('positive', async () => {
        const user = await CustomUser.create({ aNumber: '9223372036854775807' });
        expect(user.aNumber).to.equal('9223372036854775807');
        const _user = await CustomUser.findOne({
          where: { aNumber: '9223372036854775807' },
          rejectOnEmpty: true,
        });

        await expect(_user.aNumber!.toString()).to.equal('9223372036854775807');
      });

      it('negative', async () => {
        const user = await CustomUser.create({ aNumber: '-9223372036854775807' });
        expect(user.aNumber).to.equal('-9223372036854775807');

        const _user = await CustomUser.findOne({
          where: { aNumber: '-9223372036854775807' },
          rejectOnEmpty: true,
        });

        await expect(_user.aNumber!.toString()).to.equal('-9223372036854775807');
      });
    });
  });

  it('should save geometry correctly', async () => {
    const point = { type: 'Point', coordinates: [39.807_222, -76.984_722] };

    const newUser = await User.create({
      username: 'user',
      email: 'foo@bar.com',
      location: point,
    });

    expect(newUser.location).to.deep.equal(point);
  });

  it('should update geometry correctly', async () => {
    const point1 = { type: 'Point', coordinates: [39.807_222, -76.984_722] };
    const point2 = { type: 'Point', coordinates: [39.828_333, -77.232_222] };

    const oldUser = await User.create({
      username: 'user',
      email: 'foo@bar.com',
      location: point1,
    });

    await User.update({ location: point2 }, { where: { username: oldUser.username } });

    const updatedUser = await User.findOne({
      where: { username: oldUser.username },
      rejectOnEmpty: true,
    });
    expect(updatedUser.location).to.deep.equal(point2);
  });

  it('should read geometry correctly', async () => {
    const point = { type: 'Point', coordinates: [39.807_222, -76.984_722] };

    const user0 = await User.create({ username: 'user', email: 'foo@bar.com', location: point });

    const user = await User.findOne({ where: { username: user0.username }, rejectOnEmpty: true });
    expect(user.location).to.deep.equal(point);
  });
});
