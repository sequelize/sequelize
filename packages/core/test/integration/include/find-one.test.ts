import type {
  BelongsToManyAddAssociationMixin,
  BelongsToSetAssociationMixin,
  CreationOptional,
  HasOneSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  NonAttribute,
} from '@sequelize/core';

import { DataTypes, sql } from '@sequelize/core';
import { expect } from 'chai';
import { sequelize } from '../support.js';
import { createChain } from './create-chain.js';

describe('Include findOne', () => {
  it('should include a non required model, with conditions and two includes N:M 1:M', async () => {
    const A = sequelize.define('A', { name: DataTypes.STRING(40) }, { paranoid: true });

    const B = sequelize.define('B', { name: DataTypes.STRING(40) }, { paranoid: true });

    const C = sequelize.define('C', { name: DataTypes.STRING(40) }, { paranoid: true });

    const D = sequelize.define('D', { name: DataTypes.STRING(40) }, { paranoid: true });

    // Associations
    A.hasMany(B);

    B.belongsTo(D);
    B.belongsToMany(C, {
      through: 'BC',
    });

    C.belongsToMany(B, {
      through: 'BC',
    });

    D.hasMany(B);

    await sequelize.sync({ force: true });

    await A.findOne({
      include: [
        {
          model: B,
          required: false,
          include: [{ model: C, required: false }, { model: D }],
        },
      ],
    });
  });

  it('should work with a 1:M to M:1 relation with a where on the last include', async () => {
    const Model = sequelize.define('Model', {});

    const Model2 = sequelize.define('Model2', {});

    const Model4 = sequelize.define('Model4', { something: { type: DataTypes.INTEGER } });

    Model.belongsTo(Model2);
    Model2.hasMany(Model);

    Model2.hasMany(Model4);
    Model4.belongsTo(Model2);

    await sequelize.sync({ force: true });

    await Model.findOne({
      include: [
        {
          model: Model2,
          include: [{ model: Model4, where: { something: 2 } }],
        },
      ],
    });
  });

  it('should include a model with a where condition but no required', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      tasks?: NonAttribute<Model[]>;
    }

    const User = sequelize.define<UserModel>('User', {}, { paranoid: false });

    const Task = sequelize.define(
      'Task',
      {
        deletedAt: {
          type: DataTypes.DATE,
        },
      },
      { paranoid: false },
    );

    User.hasMany(Task, { foreignKey: 'userId' });
    Task.belongsTo(User, { foreignKey: 'userId' });

    await sequelize.sync({
      force: true,
    });

    const user0 = await User.create();

    await Task.bulkCreate([
      { userId: user0.get('id'), deletedAt: new Date() },
      { userId: user0.get('id'), deletedAt: new Date() },
      { userId: user0.get('id'), deletedAt: new Date() },
    ]);

    const user = await User.findOne({
      include: [{ model: Task, where: { deletedAt: null }, required: false }],
      rejectOnEmpty: true,
    });

    expect(user).to.be.ok;
    expect(user.tasks!.length).to.equal(0);
  });

  it('should include a model with a where clause when the PK field name and attribute name are different', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      id: CreationOptional<string>;
      tasks?: NonAttribute<Model[]>;
    }

    const User = sequelize.define<UserModel>('User', {
      id: {
        type: DataTypes.UUID,
        defaultValue: sql.uuidV4,
        field: 'main_id',
        primaryKey: true,
      },
    });

    const Task = sequelize.define('Task', {
      searchString: { type: DataTypes.STRING },
    });

    User.hasMany(Task, { foreignKey: 'userId' });
    Task.belongsTo(User, { foreignKey: 'userId' });

    await sequelize.sync({
      force: true,
    });

    const user0 = await User.create();

    await Task.bulkCreate([
      { userId: user0.get('id'), searchString: 'one' },
      { userId: user0.get('id'), searchString: 'two' },
    ]);

    const user = await User.findOne({
      include: [{ model: Task, where: { searchString: 'one' } }],
      rejectOnEmpty: true,
    });

    expect(user).to.be.ok;
    expect(user.tasks!.length).to.equal(1);
  });

  it('should include a model with a through.where and required true clause when the PK field name and attribute name are different', async () => {
    interface AModel extends Model<InferAttributes<AModel>, InferCreationAttributes<AModel>> {
      addB: BelongsToManyAddAssociationMixin<Model, number>;
    }

    const A = sequelize.define<AModel>('a', {});

    const B = sequelize.define('b', {});

    const AB = sequelize.define('a_b', {
      name: {
        type: DataTypes.STRING(40),
        field: 'name_id',
        primaryKey: true,
      },
    });

    A.belongsToMany(B, { through: AB });
    B.belongsToMany(A, { through: AB });

    await sequelize.sync({ force: true });

    const [a0, b] = await Promise.all([A.create({}), B.create({})]);
    await a0.addB(b, { through: { name: 'Foobar' } });

    const a = await A.findOne({
      include: [{ model: B, through: { where: { name: 'Foobar' } }, required: true }],
      rejectOnEmpty: true,
    });

    expect(a).to.not.equal(null);
    expect(a.get('bs')).to.have.length(1);
  });

  it('should still pull the main record when an included model is not required and has where restrictions without matches', async () => {
    const A = sequelize.define('a', {
      name: DataTypes.STRING(40),
    });

    const B = sequelize.define('b', {
      name: DataTypes.STRING(40),
    });

    A.belongsToMany(B, { through: 'a_b' });
    B.belongsToMany(A, { through: 'a_b' });

    await sequelize.sync({ force: true });

    await A.create({
      name: 'Foobar',
    });

    const a = await A.findOne({
      where: { name: 'Foobar' },
      include: [{ model: B, where: { name: 'idontexist' }, required: false }],
      rejectOnEmpty: true,
    });

    expect(a).to.not.equal(null);
    expect(a.get('bs')).to.deep.equal([]);
  });

  it('should support a nested include (with a where)', async () => {
    const A = sequelize.define('A', {
      name: DataTypes.STRING,
    });

    const B = sequelize.define('B', {
      flag: DataTypes.BOOLEAN,
    });

    const C = sequelize.define('C', {
      name: DataTypes.STRING,
    });

    A.hasOne(B);
    B.belongsTo(A);

    B.hasMany(C);
    C.belongsTo(B);

    await sequelize.sync({ force: true });

    const a = await A.findOne({
      include: [
        {
          model: B,
          where: { flag: true },
          include: [
            {
              model: C,
            },
          ],
        },
      ],
    });

    expect(a).to.not.exist;
  });

  it('should support a belongsTo with the targetKey option', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      username: string | null;
    }

    const User = sequelize.define<UserModel>('User', {
      username: { type: DataTypes.STRING, unique: true },
    });

    interface TaskModel extends Model<
      InferAttributes<TaskModel>,
      InferCreationAttributes<TaskModel>
    > {
      title: string | null;
      user_name: CreationOptional<string | null>;
      setUser: BelongsToSetAssociationMixin<UserModel, number>;
      user?: NonAttribute<UserModel>;
    }

    const Task = sequelize.define<TaskModel, InferAttributes<TaskModel, { omit: 'user_name' }>>(
      'Task',
      { title: DataTypes.STRING },
    );
    User.removeAttribute('id');
    Task.belongsTo(User, { foreignKey: 'user_name', targetKey: 'username' });

    await sequelize.sync({ force: true });
    const newUser = await User.create({ username: 'bob' });
    const newTask = await Task.create({ title: 'some task' });
    await newTask.setUser(newUser);

    const foundTask = await Task.findOne({
      where: { title: 'some task' },
      include: [{ model: User }],
      rejectOnEmpty: true,
    });

    expect(foundTask).to.be.ok;
    expect(foundTask.user!.username).to.equal('bob');
  });

  it('should support many levels of belongsTo (with a lower level having a where)', async () => {
    interface AModel extends Model<InferAttributes<AModel>, InferCreationAttributes<AModel>> {
      setB: HasOneSetAssociationMixin<BModel, number>;
      b?: NonAttribute<BModel>;
    }

    const A = sequelize.define<AModel>('a', {});

    interface BModel extends Model<InferAttributes<BModel>, InferCreationAttributes<BModel>> {
      c?: NonAttribute<CModel>;
    }

    const B = sequelize.define<BModel>('b', {});

    interface CModel extends Model<InferAttributes<CModel>, InferCreationAttributes<CModel>> {
      d?: NonAttribute<DModel>;
    }

    const C = sequelize.define<CModel>('c', {});

    interface DModel extends Model<InferAttributes<DModel>, InferCreationAttributes<DModel>> {
      e?: NonAttribute<EModel>;
    }

    const D = sequelize.define<DModel>('d', {});

    interface EModel extends Model<InferAttributes<EModel>, InferCreationAttributes<EModel>> {
      f?: NonAttribute<FModel>;
    }

    const E = sequelize.define<EModel>('e', {});

    interface FModel extends Model<InferAttributes<FModel>, InferCreationAttributes<FModel>> {
      g?: NonAttribute<GModel>;
    }

    const F = sequelize.define<FModel>('f', {});

    interface GModel extends Model<InferAttributes<GModel>, InferCreationAttributes<GModel>> {
      name: string | null;
      h?: NonAttribute<Model>;
    }

    const G = sequelize.define<GModel>('g', {
      name: DataTypes.STRING,
    });

    const H = sequelize.define('h', {
      name: DataTypes.STRING,
    });

    A.belongsTo(B);
    const chain = [
      B.belongsTo(C),
      C.belongsTo(D),
      D.belongsTo(E),
      E.belongsTo(F),
      F.belongsTo(G),
      G.belongsTo(H),
    ];

    await sequelize.sync({ force: true });

    const a0 = await A.create({});
    const b = await B.create();
    await createChain(b, chain, { g: { name: 'yolo' } });

    await a0.setB(b);

    const a = await A.findOne({
      include: [
        {
          model: B,
          include: [
            {
              model: C,
              include: [
                {
                  model: D,
                  include: [
                    {
                      model: E,
                      include: [
                        {
                          model: F,
                          include: [
                            {
                              model: G,
                              where: {
                                name: 'yolo',
                              },
                              include: [{ model: H }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      rejectOnEmpty: true,
    });

    expect(a.b!.c!.d!.e!.f!.g!.h).to.be.ok;
  });

  it('should work with combinding a where and a scope', async () => {
    const User = sequelize.define(
      'User',
      {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        name: DataTypes.STRING,
      },
      { underscored: true },
    );

    const Post = sequelize.define(
      'Post',
      {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, unique: true },
        owner_id: { type: DataTypes.INTEGER, unique: 'combiIndex' },
        owner_type: {
          type: DataTypes.ENUM(['user', 'org']),
          defaultValue: 'user',
          unique: 'combiIndex',
        },
        private: { type: DataTypes.BOOLEAN, defaultValue: false },
      },
      { underscored: true },
    );

    User.hasMany(Post, {
      foreignKey: 'owner_id',
      scope: { owner_type: 'user' },
      as: 'UserPosts',
      foreignKeyConstraints: false,
    });
    Post.belongsTo(User, { foreignKey: 'owner_id', as: 'Owner', foreignKeyConstraints: false });

    await sequelize.sync({ force: true });

    await User.findOne({
      where: { id: 2 },
      include: [{ model: Post, as: 'UserPosts', where: { private: true } }],
    });
  });
});
