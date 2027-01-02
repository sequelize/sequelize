import type {
  CreationOptional,
  HasManySetAssociationsMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { sequelize } from '../support.js';

describe('Instance toJSON', () => {
  interface UserModel extends Model<
    InferAttributes<UserModel>,
    InferCreationAttributes<UserModel>
  > {
    id: CreationOptional<number>;
    username: string | null;
    age: number | null;
    level: number | null;
    isUser: CreationOptional<boolean | null>;
    isAdmin: boolean | null;
    setProjects: HasManySetAssociationsMixin<NiceProjectModel, number>;
    Projects?: NonAttribute<NiceProjectModel[]>;
  }

  let User: ModelStatic<UserModel>;
  interface NiceProjectModel extends Model<
    InferAttributes<NiceProjectModel>,
    InferCreationAttributes<NiceProjectModel>
  > {
    id: CreationOptional<number>;
    title: string | null;
    lovelyUserId: CreationOptional<number | null>;
    LovelyUser?: NonAttribute<UserModel>;
  }

  let Project: ModelStatic<NiceProjectModel>;

  beforeEach(async () => {
    User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' }>>(
      'User',
      {
        username: { type: DataTypes.STRING },
        age: DataTypes.INTEGER,
        level: { type: DataTypes.INTEGER },
        isUser: {
          type: DataTypes.BOOLEAN,
          defaultValue: false,
        },
        isAdmin: { type: DataTypes.BOOLEAN },
      },
      {
        timestamps: false,
      },
    );

    Project = sequelize.define<
      NiceProjectModel,
      InferAttributes<NiceProjectModel, { omit: 'id' | 'lovelyUserId' }>
    >('NiceProject', { title: DataTypes.STRING }, { timestamps: false });

    User.hasMany(Project, { as: 'Projects', foreignKey: 'lovelyUserId' });
    Project.belongsTo(User, { as: 'LovelyUser', foreignKey: 'lovelyUserId' });

    await User.sync({ force: true });

    await Project.sync({ force: true });
  });

  it("doesn't return instance that isn't defined", async () => {
    const project0 = await Project.create({ lovelyUserId: null });

    const project = await Project.findOne({
      where: {
        id: project0.id,
      },
      include: [{ model: User, as: 'LovelyUser' }],
      rejectOnEmpty: true,
    });

    const json = project.toJSON();
    expect(json).to.have.property('LovelyUser', null);
  });

  it("doesn't return instances that aren't defined", async () => {
    const user0 = await User.create({ username: 'cuss' });

    const user = await User.findOne({
      where: {
        id: user0.id,
      },
      include: [{ model: Project, as: 'Projects' }],
      rejectOnEmpty: true,
    });

    expect(user.Projects).to.be.instanceof(Array);
    expect(user.Projects).to.be.length(0);
  });

  describe('build', () => {
    it('returns an object containing all values', () => {
      const user = User.build({
        username: 'Adam',
        age: 22,
        level: -1,
        isUser: false,
        isAdmin: true,
      });

      expect(user.toJSON()).to.deep.equal({
        id: null,
        username: 'Adam',
        age: 22,
        level: -1,
        isUser: false,
        isAdmin: true,
      });
    });

    it('returns a response that can be stringified', () => {
      const user = User.build({
        username: 'test.user',
        age: 99,
        isAdmin: true,
        isUser: false,
      });
      expect(JSON.stringify(user)).to.deep.equal(
        '{"id":null,"username":"test.user","age":99,"isAdmin":true,"isUser":false}',
      );
    });

    it('returns a response that can be stringified and then parsed', () => {
      const user = User.build({ username: 'test.user', age: 99, isAdmin: true });
      expect(JSON.parse(JSON.stringify(user))).to.deep.equal({
        username: 'test.user',
        age: 99,
        isAdmin: true,
        isUser: false,
        id: null,
      });
    });
  });

  describe('create', () => {
    it('returns an object containing all values', async () => {
      const user = await User.create({
        username: 'Adam',
        age: 22,
        level: -1,
        isUser: false,
        isAdmin: true,
      });

      expect(user.toJSON()).to.deep.equal({
        id: user.get('id'),
        username: 'Adam',
        age: 22,
        isUser: false,
        isAdmin: true,
        level: -1,
      });
    });

    it('returns a response that can be stringified', async () => {
      const user = await User.create({
        username: 'test.user',
        age: 99,
        isAdmin: true,
        isUser: false,
        level: null,
      });

      expect(JSON.stringify(user)).to.deep.equal(
        `{"id":${user.get('id')},"username":"test.user","age":99,"isAdmin":true,"isUser":false,"level":null}`,
      );
    });

    it('returns a response that can be stringified and then parsed', async () => {
      const user = await User.create({
        username: 'test.user',
        age: 99,
        isAdmin: true,
        level: null,
      });

      expect(JSON.parse(JSON.stringify(user))).to.deep.equal({
        age: 99,
        id: user.get('id'),
        isAdmin: true,
        isUser: false,
        level: null,
        username: 'test.user',
      });
    });
  });

  describe('find', () => {
    it('returns an object containing all values', async () => {
      const user0 = await User.create({
        username: 'Adam',
        age: 22,
        level: -1,
        isUser: false,
        isAdmin: true,
      });

      const user = await User.findByPk(user0.get('id'), { rejectOnEmpty: true });
      expect(user.toJSON()).to.deep.equal({
        id: user.get('id'),
        username: 'Adam',
        age: 22,
        level: -1,
        isUser: false,
        isAdmin: true,
      });
    });

    it('returns a response that can be stringified', async () => {
      const user0 = await User.create({
        username: 'test.user',
        age: 99,
        isAdmin: true,
        isUser: false,
      });

      const user = await User.findByPk(user0.get('id'), { rejectOnEmpty: true });
      expect(JSON.stringify(user)).to.deep.equal(
        `{"id":${user.get('id')},"username":"test.user","age":99,"level":null,"isUser":false,"isAdmin":true}`,
      );
    });

    it('returns a response that can be stringified and then parsed', async () => {
      const user0 = await User.create({
        username: 'test.user',
        age: 99,
        isAdmin: true,
      });

      const user = await User.findByPk(user0.get('id'), { rejectOnEmpty: true });
      expect(JSON.parse(JSON.stringify(user))).to.deep.equal({
        id: user.get('id'),
        username: 'test.user',
        age: 99,
        isAdmin: true,
        isUser: false,
        level: null,
      });
    });
  });

  it('includes the eagerly loaded associations', async () => {
    const user = await User.create({ username: 'fnord', age: 1, isAdmin: true });
    const project = await Project.create({ title: 'fnord' });
    await user.setProjects([project]);
    const users = await User.findAll({ include: [{ model: Project, as: 'Projects' }] });
    const _user = users[0];

    expect(_user.Projects).to.exist;
    expect(JSON.parse(JSON.stringify(_user)).Projects).to.exist;

    const projects = await Project.findAll({
      include: [{ model: User, as: 'LovelyUser' }],
    });
    const _project = projects[0];

    expect(_project.LovelyUser).to.exist;
    expect(JSON.parse(JSON.stringify(_project)).LovelyUser).to.exist;
  });
});
