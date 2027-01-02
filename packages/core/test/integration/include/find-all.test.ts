import type {
  BelongsToManyAddAssociationMixin,
  BelongsToManyAddAssociationsMixin,
  BelongsToManyCreateAssociationMixin,
  BelongsToManySetAssociationsMixin,
  BelongsToSetAssociationMixin,
  CreationOptional,
  HasManyAddAssociationMixin,
  HasManyAddAssociationsMixin,
  HasManyCreateAssociationMixin,
  HasManySetAssociationsMixin,
  HasOneSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  NonAttribute,
} from '@sequelize/core';
/* eslint-disable no-await-in-loop */
import { DataTypes, Op, sql } from '@sequelize/core';
import { expect } from 'chai';
import partition from 'lodash/partition.js';
import promiseProps from 'p-props';
import { sequelize } from '../support.js';
import { createChain } from './create-chain.js';

function sortById(a: { id: number }, b: { id: number }) {
  return a.id < b.id ? -1 : 1;
}

describe('Include findAll', () => {
  async function fixtureA() {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setProducts: HasManySetAssociationsMixin<ProductModel, number>;
    }

    const User = sequelize.define<UserModel>('User', {});

    interface CompanyModel extends Model {
      name: string | null;
    }

    const Company = sequelize.define<CompanyModel>('Company', {
      name: DataTypes.STRING,
    });

    interface ProductModel extends Model<
      InferAttributes<ProductModel>,
      InferCreationAttributes<ProductModel>
    > {
      id: CreationOptional<number>;
      title: string | null;
      setTags: BelongsToManySetAssociationsMixin<Model, number>;
      setCategory: BelongsToSetAssociationMixin<Model, number>;
      userId: CreationOptional<number | null>;
      setCompany: BelongsToSetAssociationMixin<Model, number>;
      company?: NonAttribute<CompanyModel>;
      prices?: NonAttribute<PriceModel[]>;
      tags?: NonAttribute<TagModel[]>;
      user?: NonAttribute<UserModel>;
    }

    const Product = sequelize.define<
      ProductModel,
      InferAttributes<ProductModel, { omit: 'id' | 'userId' }>
    >('Product', {
      title: DataTypes.STRING,
    });

    interface TagModel extends Model {
      name: string | null;
    }

    const Tag = sequelize.define<TagModel>('Tag', {
      name: DataTypes.STRING,
    });

    interface PriceModel extends Model {
      value: number | null;
    }

    const Price = sequelize.define<PriceModel>('Price', {
      value: DataTypes.FLOAT,
    });

    const Customer = sequelize.define('Customer', {
      name: DataTypes.STRING,
    });

    interface GroupModel extends Model<
      InferAttributes<GroupModel>,
      InferCreationAttributes<GroupModel>
    > {
      id: CreationOptional<number>;
      name: string | null;
    }

    const Group = sequelize.define<GroupModel, InferAttributes<GroupModel, { omit: 'id' }>>(
      'Group',
      {
        name: DataTypes.STRING,
      },
    );

    const GroupMember = sequelize.define('GroupMember', {});

    interface RankModel extends Model<
      InferAttributes<RankModel>,
      InferCreationAttributes<RankModel>
    > {
      id: CreationOptional<number>;
      name: string | null;
      canInvite: CreationOptional<number | null>;
      canRemove: CreationOptional<number | null>;
      canPost: CreationOptional<number | null>;
    }

    const Rank = sequelize.define<RankModel, InferAttributes<RankModel, { omit: 'id' }>>('Rank', {
      name: DataTypes.STRING,
      canInvite: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      canRemove: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      canPost: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
    });

    User.hasMany(Product);
    Product.belongsTo(User);

    Product.belongsToMany(Tag, { through: 'product_tag' });
    Tag.belongsToMany(Product, { through: 'product_tag' });
    Product.belongsTo(Tag, { as: 'Category' });
    Product.belongsTo(Company);

    Product.hasMany(Price);
    Price.belongsTo(Product);

    User.hasMany(GroupMember, { as: 'Memberships' });
    GroupMember.belongsTo(User);
    GroupMember.belongsTo(Rank);
    GroupMember.belongsTo(Group);
    Group.hasMany(GroupMember, { as: 'Memberships' });

    await sequelize.sync({ force: true });
    await Group.bulkCreate([{ name: 'Developers' }, { name: 'Designers' }, { name: 'Managers' }]);
    const groups = await Group.findAll();
    await Company.bulkCreate([
      { name: 'Sequelize' },
      { name: 'Coca Cola' },
      { name: 'Bonanza' },
      { name: 'NYSE' },
      { name: 'Coshopr' },
    ]);
    const companies = await Company.findAll();
    await Rank.bulkCreate([
      { name: 'Admin', canInvite: 1, canRemove: 1, canPost: 1 },
      { name: 'Trustee', canInvite: 1, canRemove: 0, canPost: 1 },
      { name: 'Member', canInvite: 1, canRemove: 0, canPost: 0 },
    ]);
    const ranks = await Rank.findAll();
    await Tag.bulkCreate([
      { name: 'A' },
      { name: 'B' },
      { name: 'C' },
      { name: 'D' },
      { name: 'E' },
    ]);
    const tags = await Tag.findAll();
    for (const i of [0, 1, 2, 3, 4]) {
      const user = await User.create();
      await Product.bulkCreate([
        { title: 'Chair' },
        { title: 'Desk' },
        { title: 'Bed' },
        { title: 'Pen' },
        { title: 'Monitor' },
      ]);
      const products = await Product.findAll({ order: [['id', 'ASC']] });
      const groupMembers = [
        { groupId: groups[0].id, rankId: ranks[0].id },
        { groupId: groups[1].id, rankId: ranks[2].id },
      ];
      if (i < 3) {
        groupMembers.push({ groupId: groups[2].id, rankId: ranks[1].id });
      }

      await Promise.all([
        GroupMember.bulkCreate(groupMembers),
        user.setProducts([products[i * 5 + 0], products[i * 5 + 1], products[i * 5 + 3]]),
        products[i * 5 + 0].setTags([tags[0], tags[2]]),
        products[i * 5 + 1].setTags([tags[1]]),
        products[i * 5 + 0].setCategory(tags[1]),
        products[i * 5 + 2].setTags([tags[0]]),
        products[i * 5 + 3].setTags([tags[0]]),
        products[i * 5 + 0].setCompany(companies[4]),
        products[i * 5 + 1].setCompany(companies[3]),
        products[i * 5 + 2].setCompany(companies[2]),
        products[i * 5 + 3].setCompany(companies[1]),
        products[i * 5 + 4].setCompany(companies[0]),
        Price.bulkCreate([
          { productId: products[i * 5 + 0].id, value: 5 },
          { productId: products[i * 5 + 0].id, value: 10 },
          { productId: products[i * 5 + 1].id, value: 5 },
          { productId: products[i * 5 + 1].id, value: 10 },
          { productId: products[i * 5 + 1].id, value: 15 },
          { productId: products[i * 5 + 1].id, value: 20 },
          { productId: products[i * 5 + 2].id, value: 20 },
          { productId: products[i * 5 + 3].id, value: 20 },
        ]),
      ]);
    }

    return {
      User,
      Company,
      Product,
      Tag,
      Price,
      Customer,
      Group,
      GroupMember,
      Rank,
    };
  }

  it('should work on a nested set of relations with a where condition in between relations', async () => {
    const User = sequelize.define('User', {});

    const SubscriptionForm = sequelize.define('SubscriptionForm', {});

    const Collection = sequelize.define('Collection', {});

    const Category = sequelize.define('Category', {});

    const SubCategory = sequelize.define('SubCategory', {});

    const Capital = sequelize.define('Capital', {});

    User.hasOne(SubscriptionForm, { foreignKey: 'boundUser' });
    SubscriptionForm.belongsTo(User, { foreignKey: 'boundUser' });

    SubscriptionForm.hasOne(Collection, { foreignKey: 'boundDesigner' });
    Collection.belongsTo(SubscriptionForm, { foreignKey: 'boundDesigner' });

    SubscriptionForm.belongsTo(Category, { foreignKey: 'boundCategory' });
    Category.hasMany(SubscriptionForm, { foreignKey: 'boundCategory' });

    Capital.hasMany(Category, { foreignKey: 'boundCapital' });
    Category.belongsTo(Capital, { foreignKey: 'boundCapital' });

    Category.hasMany(SubCategory, { foreignKey: 'boundCategory' });
    SubCategory.belongsTo(Category, { foreignKey: 'boundCategory' });

    await sequelize.sync({ force: true });

    await User.findOne({
      include: [
        {
          model: SubscriptionForm,
          include: [
            {
              model: Collection,
              where: {
                id: 13,
              },
            },
            {
              model: Category,
              include: [
                {
                  model: SubCategory,
                },
                {
                  model: Capital,
                  include: [
                    {
                      model: Category,
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should accept nested `where` and `limit` at the same time', async () => {
    interface ProductModel extends Model<
      InferAttributes<ProductModel>,
      InferCreationAttributes<ProductModel>
    > {
      title: string | null;
      addTag: BelongsToManyAddAssociationMixin<Model, number>;
    }

    const Product = sequelize.define<ProductModel>('Product', {
      title: DataTypes.STRING,
    });

    const Tag = sequelize.define('Tag', {
      name: DataTypes.STRING,
    });

    const ProductTag = sequelize.define('ProductTag', {
      priority: DataTypes.INTEGER,
    });

    interface SetModel extends Model<InferAttributes<SetModel>, InferCreationAttributes<SetModel>> {
      title: string | null;
      addProducts: HasManyAddAssociationsMixin<ProductModel, number>;
    }

    const Set = sequelize.define<SetModel>('Set', {
      title: DataTypes.STRING,
    });

    Set.hasMany(Product, { inverse: 'Set', as: 'Products' });
    Product.belongsToMany(Tag, { through: ProductTag });
    Tag.belongsToMany(Product, { through: ProductTag });

    await sequelize.sync({ force: true });

    await Promise.all([
      Set.bulkCreate([{ title: 'office' }]),
      Product.bulkCreate([{ title: 'Chair' }, { title: 'Desk' }, { title: 'Dress' }]),
      Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]),
    ]);

    const [sets, products, tags] = await Promise.all([
      Set.findAll(),
      Product.findAll(),
      Tag.findAll(),
    ]);

    await Promise.all([
      sets[0].addProducts([products[0], products[1]]),
      products[0]
        .addTag(tags[0], { through: { priority: 1 } })
        .then(async () => {
          return products[0].addTag(tags[1], { through: { priority: 2 } });
        })
        .then(async () => {
          return products[0].addTag(tags[2], { through: { priority: 1 } });
        }),
      products[1]
        .addTag(tags[1], { through: { priority: 2 } })
        .then(async () => {
          return products[2].addTag(tags[1], { through: { priority: 3 } });
        })
        .then(async () => {
          return products[2].addTag(tags[2], { through: { priority: 0 } });
        }),
    ]);

    await Set.findAll({
      include: [
        {
          model: Product,
          include: [
            {
              model: Tag,
              where: {
                name: 'A',
              },
            },
          ],
        },
      ],
      limit: 1,
    });
  });

  it('should support an include with multiple different association types', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      id: CreationOptional<number>;

      setProducts: HasManySetAssociationsMixin<ProductModel, number>;
      Memberships?: NonAttribute<GroupMemberModel[]>;
      products?: NonAttribute<ProductModel[]>;
    }

    const User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' }>>(
      'User',
      {},
    );

    interface ProductModel extends Model<
      InferAttributes<ProductModel>,
      InferCreationAttributes<ProductModel>
    > {
      id: CreationOptional<number>;
      title: string | null;
      setTags: BelongsToManySetAssociationsMixin<Model, number>;
      setCategory: BelongsToSetAssociationMixin<Model, number>;
      tags?: NonAttribute<Model[]>;
      Category?: NonAttribute<Model>;
      prices?: NonAttribute<Model[]>;
    }

    const Product = sequelize.define<ProductModel, InferAttributes<ProductModel, { omit: 'id' }>>(
      'Product',
      {
        title: DataTypes.STRING,
      },
    );

    const Tag = sequelize.define('Tag', {
      name: DataTypes.STRING,
    });

    const Price = sequelize.define('Price', {
      value: DataTypes.FLOAT,
    });

    interface GroupModel extends Model<
      InferAttributes<GroupModel>,
      InferCreationAttributes<GroupModel>
    > {
      id: CreationOptional<number>;
      name: string | null;
    }

    const Group = sequelize.define<GroupModel, InferAttributes<GroupModel, { omit: 'id' }>>(
      'Group',
      {
        name: DataTypes.STRING,
      },
    );

    interface GroupMemberModel extends Model<
      InferAttributes<GroupMemberModel>,
      InferCreationAttributes<GroupMemberModel>
    > {
      group?: NonAttribute<GroupModel>;
      rank?: NonAttribute<RankModel>;
      id: CreationOptional<number>;
      userId: CreationOptional<number | null>;
      groupId: CreationOptional<number | null>;
      rankId: CreationOptional<number | null>;
    }

    const GroupMember = sequelize.define<
      GroupMemberModel,
      InferAttributes<GroupMemberModel, { omit: 'id' | 'userId' | 'groupId' | 'rankId' }>
    >('GroupMember', {});

    interface RankModel extends Model<
      InferAttributes<RankModel>,
      InferCreationAttributes<RankModel>
    > {
      id: CreationOptional<number>;
      name: string | null;
      canInvite: CreationOptional<number | null>;
      canRemove: CreationOptional<number | null>;
    }

    const Rank = sequelize.define<RankModel, InferAttributes<RankModel, { omit: 'id' }>>('Rank', {
      name: DataTypes.STRING,
      canInvite: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      canRemove: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
    });

    User.hasMany(Product);
    Product.belongsTo(User);

    Product.belongsToMany(Tag, { through: 'product_tag' });
    Tag.belongsToMany(Product, { through: 'product_tag' });
    Product.belongsTo(Tag, { as: 'Category' });

    Product.hasMany(Price);
    Price.belongsTo(Product);

    User.hasMany(GroupMember, { as: 'Memberships' });
    GroupMember.belongsTo(User);
    GroupMember.belongsTo(Rank);
    GroupMember.belongsTo(Group);
    Group.hasMany(GroupMember, { as: 'Memberships' });

    await sequelize.sync({ force: true });
    const [groups, ranks, tags] = await Promise.all([
      Group.bulkCreate([{ name: 'Developers' }, { name: 'Designers' }]).then(async () =>
        Group.findAll(),
      ),
      Rank.bulkCreate([
        { name: 'Admin', canInvite: 1, canRemove: 1 },
        { name: 'Member', canInvite: 1, canRemove: 0 },
      ]).then(async () => Rank.findAll()),
      Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]).then(async () => Tag.findAll()),
    ]);
    for (const i of [0, 1, 2, 3, 4]) {
      const [user, products] = await Promise.all([
        User.create(),
        Product.bulkCreate([{ title: 'Chair' }, { title: 'Desk' }]).then(async () =>
          Product.findAll({ order: [['id', 'ASC']] }),
        ),
      ]);
      await Promise.all([
        GroupMember.bulkCreate([
          { userId: user.id, groupId: groups[0].id, rankId: ranks[0].id },
          { userId: user.id, groupId: groups[1].id, rankId: ranks[1].id },
        ]),
        user.setProducts([products[i * 2 + 0], products[i * 2 + 1]]),
        products[i * 2 + 0].setTags([tags[0], tags[2]]),
        products[i * 2 + 1].setTags([tags[1]]),
        products[i * 2 + 0].setCategory(tags[1]),
        Price.bulkCreate([
          { productId: products[i * 2 + 0].id, value: 5 },
          { productId: products[i * 2 + 0].id, value: 10 },
          { productId: products[i * 2 + 1].id, value: 5 },
          { productId: products[i * 2 + 1].id, value: 10 },
          { productId: products[i * 2 + 1].id, value: 15 },
          { productId: products[i * 2 + 1].id, value: 20 },
        ]),
      ]);
      const users = await User.findAll({
        include: [
          {
            model: GroupMember,
            as: 'Memberships',
            include: [Group, Rank],
          },
          {
            model: Product,
            include: ['tags', { model: Tag, as: 'Category' }, Price],
          },
        ],
        order: [['id', 'ASC']],
      });
      expect(users).to.have.length(i + 1);
      for (const foundUser of users) {
        foundUser.Memberships!.sort(sortById);

        expect(foundUser.Memberships!.length).to.equal(2);
        expect(foundUser.Memberships![0].group!.name).to.equal('Developers');
        expect(foundUser.Memberships![0].rank!.canRemove).to.equal(1);
        expect(foundUser.Memberships![1].group!.name).to.equal('Designers');
        expect(foundUser.Memberships![1].rank!.canRemove).to.equal(0);

        foundUser.products!.sort(sortById);
        expect(foundUser.products!.length).to.equal(2);
        expect(foundUser.products![0].tags!.length).to.equal(2);
        expect(foundUser.products![1].tags!.length).to.equal(1);
        expect(foundUser.products![0].Category).to.be.ok;
        expect(foundUser.products![1].Category).not.to.be.ok;

        expect(foundUser.products![0].prices!.length).to.equal(2);
        expect(foundUser.products![1].prices!.length).to.equal(4);
      }
    }
  });

  it('should support many levels of belongsTo', async () => {
    interface AModel extends Model<InferAttributes<AModel>, InferCreationAttributes<AModel>> {
      b?: NonAttribute<BModel>;
      setB: BelongsToSetAssociationMixin<BModel, number>;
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
      h?: NonAttribute<Model>;
    }

    const G = sequelize.define<GModel>('g', {});

    const H = sequelize.define('h', {});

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

    await A.bulkCreate([{}, {}, {}, {}, {}, {}, {}, {}]);
    const as0 = await A.findAll();
    const b = await B.create();
    await createChain(b, chain);
    await Promise.all(as0.map(async a => a.setB(b)));

    const as = await A.findAll({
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
    });

    expect(as.length).to.be.ok;

    for (const a of as) {
      expect(a.b!.c!.d!.e!.f!.g!.h).to.be.ok;
    }
  });

  it('should support many levels of belongsTo (with a lower level having a where)', async () => {
    interface AModel extends Model<InferAttributes<AModel>, InferCreationAttributes<AModel>> {
      b?: NonAttribute<BModel>;
      setB: BelongsToSetAssociationMixin<BModel, number>;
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

    await A.bulkCreate([{}, {}, {}, {}, {}, {}, {}, {}]);
    const as0 = await A.findAll();
    const b = await B.create();
    await createChain(b, chain, { g: { name: 'yolo' } });
    await Promise.all(as0.map(async a => a.setB(b)));

    const as = await A.findAll({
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
    });

    expect(as.length).to.be.ok;

    for (const a of as) {
      expect(a.b!.c!.d!.e!.f!.g!.h).to.be.ok;
    }
  });

  it('should support ordering with only belongsTo includes', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setItemA: BelongsToSetAssociationMixin<ItemModel, number>;
      setItemB: BelongsToSetAssociationMixin<ItemModel, number>;
      setOrder: BelongsToSetAssociationMixin<OrderModel, number>;
      itemA_id: CreationOptional<number | null>;
      itemB_id: CreationOptional<number | null>;
      itemA?: NonAttribute<ItemModel>;
      order?: NonAttribute<OrderModel>;
    }

    const User = sequelize.define<
      UserModel,
      InferAttributes<UserModel, { omit: 'itemA_id' | 'itemB_id' }>
    >('User', {});

    interface ItemModel extends Model<
      InferAttributes<ItemModel>,
      InferCreationAttributes<ItemModel>
    > {
      test: string | null;
    }

    const Item = sequelize.define<ItemModel>('Item', { test: DataTypes.STRING });

    interface OrderModel extends Model<
      InferAttributes<OrderModel>,
      InferCreationAttributes<OrderModel>
    > {
      position: number | null;
    }

    const Order = sequelize.define<OrderModel>('Order', { position: DataTypes.INTEGER });

    User.belongsTo(Item, { as: 'itemA', foreignKey: 'itemA_id' });
    User.belongsTo(Item, { as: 'itemB', foreignKey: 'itemB_id' });
    User.belongsTo(Order);

    await sequelize.sync();

    const results = await promiseProps({
      users: User.bulkCreate([{}, {}, {}]).then(async () => {
        return User.findAll();
      }),
      items: Item.bulkCreate([
        { test: 'abc' },
        { test: 'def' },
        { test: 'ghi' },
        { test: 'jkl' },
      ]).then(async () => {
        return Item.findAll({ order: ['id'] });
      }),
      orders: Order.bulkCreate([{ position: 2 }, { position: 3 }, { position: 1 }]).then(
        async () => {
          return Order.findAll({ order: ['id'] });
        },
      ),
    });

    const user1 = results.users[0];
    const user2 = results.users[1];
    const user3 = results.users[2];

    const item1 = results.items[0];
    const item2 = results.items[1];
    const item3 = results.items[2];
    const item4 = results.items[3];

    const order1 = results.orders[0];
    const order2 = results.orders[1];
    const order3 = results.orders[2];

    await Promise.all([
      user1.setItemA(item1),
      user1.setItemB(item2),
      user1.setOrder(order3),
      user2.setItemA(item3),
      user2.setItemB(item4),
      user2.setOrder(order2),
      user3.setItemA(item1),
      user3.setItemB(item4),
      user3.setOrder(order1),
    ]);

    const as = await User.findAll({
      include: [
        { model: Item, as: 'itemA', where: { test: 'abc' } },
        { model: Item, as: 'itemB' },
        Order,
      ],
      order: [[Order, 'position']],
    });

    expect(as.length).to.eql(2);

    expect(as[0].itemA!.test).to.eql('abc');
    expect(as[1].itemA!.test).to.eql('abc');

    expect(as[0].order!.position).to.eql(1);
    expect(as[1].order!.position).to.eql(2);
  });

  it('should include attributes from through models', async () => {
    interface ProductModel extends Model<
      InferAttributes<ProductModel>,
      InferCreationAttributes<ProductModel>
    > {
      title: string | null;
      addTag: BelongsToManyAddAssociationMixin<TagModel, number>;
      tags?: NonAttribute<TagModel[]>;
    }

    const Product = sequelize.define<ProductModel>('Product', {
      title: DataTypes.STRING,
    });

    interface TagModel extends Model<InferAttributes<TagModel>, InferCreationAttributes<TagModel>> {
      name: string | null;
      ProductTag?: NonAttribute<ProductTagModel>;
    }

    const Tag = sequelize.define<TagModel>('Tag', {
      name: DataTypes.STRING,
    });

    interface ProductTagModel extends Model<
      InferAttributes<ProductTagModel>,
      InferCreationAttributes<ProductTagModel>
    > {
      priority: number | null;
    }

    const ProductTag = sequelize.define<ProductTagModel>('ProductTag', {
      priority: DataTypes.INTEGER,
    });

    Product.belongsToMany(Tag, { through: ProductTag });
    Tag.belongsToMany(Product, { through: ProductTag });

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      products: Product.bulkCreate([
        { title: 'Chair' },
        { title: 'Desk' },
        { title: 'Dress' },
      ]).then(async () => {
        return Product.findAll();
      }),
      tags: Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]).then(async () => {
        return Tag.findAll();
      }),
    });

    await Promise.all([
      results.products[0].addTag(results.tags[0], { through: { priority: 1 } }),
      results.products[0].addTag(results.tags[1], { through: { priority: 2 } }),
      results.products[1].addTag(results.tags[1], { through: { priority: 1 } }),
      results.products[2].addTag(results.tags[0], { through: { priority: 3 } }),
      results.products[2].addTag(results.tags[1], { through: { priority: 1 } }),
      results.products[2].addTag(results.tags[2], { through: { priority: 2 } }),
    ]);

    const products = await Product.findAll({
      include: [{ model: Tag }],
      order: [
        ['id', 'ASC'],
        [Tag, 'id', 'ASC'],
      ],
    });

    expect(products[0].tags![0].ProductTag!.priority).to.equal(1);
    expect(products[0].tags![1].ProductTag!.priority).to.equal(2);

    expect(products[1].tags![0].ProductTag!.priority).to.equal(1);

    expect(products[2].tags![0].ProductTag!.priority).to.equal(3);
    expect(products[2].tags![1].ProductTag!.priority).to.equal(1);
    expect(products[2].tags![2].ProductTag!.priority).to.equal(2);
  });

  it('should support a required belongsTo include', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setGroup: BelongsToSetAssociationMixin<Model, number>;
      group?: NonAttribute<Model>;
    }

    const User = sequelize.define<UserModel>('User', {});

    const Group = sequelize.define('Group', {});

    User.belongsTo(Group);

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      groups: Group.bulkCreate([{}, {}]).then(async () => {
        return Group.findAll();
      }),
      users: User.bulkCreate([{}, {}, {}]).then(async () => {
        return User.findAll();
      }),
    });

    await results.users[2].setGroup(results.groups[1]);

    const users = await User.findAll({
      include: [{ model: Group, required: true }],
    });

    expect(users.length).to.equal(1);
    expect(users[0].group).to.be.ok;
  });

  it('should be possible to extend the on clause with a where option on a belongsTo include', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setGroup: BelongsToSetAssociationMixin<GroupModel, number>;
      group?: NonAttribute<GroupModel>;
    }

    const User = sequelize.define<UserModel>('User', {});

    interface GroupModel extends Model<
      InferAttributes<GroupModel>,
      InferCreationAttributes<GroupModel>
    > {
      name: string | null;
    }

    const Group = sequelize.define<GroupModel>('Group', {
      name: DataTypes.STRING,
    });

    User.belongsTo(Group);

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      groups: Group.bulkCreate([{ name: 'A' }, { name: 'B' }]).then(async () => {
        return Group.findAll();
      }),
      users: User.bulkCreate([{}, {}]).then(async () => {
        return User.findAll();
      }),
    });

    await Promise.all([
      results.users[0].setGroup(results.groups[1]),
      results.users[1].setGroup(results.groups[0]),
    ]);

    const users = await User.findAll({
      include: [{ model: Group, where: { name: 'A' } }],
    });

    expect(users.length).to.equal(1);
    expect(users[0].group).to.be.ok;
    expect(users[0].group!.name).to.equal('A');
  });

  it('should be possible to extend the on clause with a where option on a belongsTo include', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setGroup: BelongsToSetAssociationMixin<Model, number>;
      group?: NonAttribute<Model>;
    }

    const User = sequelize.define<UserModel>('User', {});

    const Group = sequelize.define('Group', {
      name: DataTypes.STRING,
    });

    User.belongsTo(Group);

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      groups: Group.bulkCreate([{ name: 'A' }, { name: 'B' }]).then(async () => {
        return Group.findAll();
      }),
      users: User.bulkCreate([{}, {}]).then(async () => {
        return User.findAll();
      }),
    });

    await Promise.all([
      results.users[0].setGroup(results.groups[1]),
      results.users[1].setGroup(results.groups[0]),
    ]);

    const users = await User.findAll({
      include: [{ model: Group, required: true }],
    });

    expect(users).to.have.length(2);
    for (const user of users) {
      expect(user.group).to.be.ok;
    }
  });

  it('should be possible to define a belongsTo include as required with child hasMany not required', async () => {
    interface AddressModel extends Model<
      InferAttributes<AddressModel>,
      InferCreationAttributes<AddressModel>
    > {
      id: CreationOptional<number>;
      active: boolean | null;
      streetId: CreationOptional<number | null>;
      street?: NonAttribute<StreetModel>;
    }

    const Address = sequelize.define<
      AddressModel,
      InferAttributes<AddressModel, { omit: 'id' | 'streetId' }>
    >('Address', { active: DataTypes.BOOLEAN });

    interface StreetModel extends Model<
      InferAttributes<StreetModel>,
      InferCreationAttributes<StreetModel>
    > {
      id: CreationOptional<number>;
      active: boolean | null;
    }

    const Street = sequelize.define<StreetModel, InferAttributes<StreetModel, { omit: 'id' }>>(
      'Street',
      { active: DataTypes.BOOLEAN },
    );

    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      username: string | null;
      addressId: CreationOptional<number | null>;
      address?: NonAttribute<AddressModel>;
    }

    const User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'addressId' }>>(
      'User',
      { username: DataTypes.STRING },
    );

    // Associate
    User.belongsTo(Address, { foreignKey: 'addressId' });
    Address.hasMany(User, { foreignKey: 'addressId' });

    Address.belongsTo(Street, { foreignKey: 'streetId' });
    Street.hasMany(Address, { foreignKey: 'streetId' });

    // Sync
    await sequelize.sync({ force: true });

    const street = await Street.create({ active: true });
    const address = await Address.create({ active: true, streetId: street.id });
    await User.create({ username: 'John', addressId: address.id });

    const john = await User.findOne({
      where: { username: 'John' },
      include: [
        {
          model: Address,
          required: true,
          where: {
            active: true,
          },
          include: [
            {
              model: Street,
            },
          ],
        },
      ],
      rejectOnEmpty: true,
    });

    expect(john.address).to.be.ok;
    expect(john.address!.street).to.be.ok;
  });

  it('should be possible to define a belongsTo include as required with child hasMany with limit', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setGroup: BelongsToSetAssociationMixin<GroupModel, number>;
      group?: NonAttribute<GroupModel>;
    }

    const User = sequelize.define<UserModel>('User', {});

    interface GroupModel extends Model<
      InferAttributes<GroupModel>,
      InferCreationAttributes<GroupModel>
    > {
      name: string | null;
      categories?: NonAttribute<Model[]>;
      setCategories: HasManySetAssociationsMixin<Model, number>;
    }

    const Group = sequelize.define<GroupModel>('Group', {
      name: DataTypes.STRING,
    });

    const Category = sequelize.define('Category', {
      category: DataTypes.STRING,
    });

    User.belongsTo(Group);
    Group.hasMany(Category);

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      groups: Group.bulkCreate([{ name: 'A' }, { name: 'B' }]).then(async () => {
        return Group.findAll();
      }),
      users: User.bulkCreate([{}, {}]).then(async () => {
        return User.findAll();
      }),
      categories: Category.bulkCreate([{}, {}]).then(async () => {
        return Category.findAll();
      }),
    });

    await Promise.all([
      results.users[0].setGroup(results.groups[1]),
      results.users[1].setGroup(results.groups[0]),
      Promise.all(
        results.groups.map(async group => {
          return group.setCategories(results.categories);
        }),
      ),
    ]);

    const users = await User.findAll({
      include: [
        {
          model: Group,
          required: true,
          include: [{ model: Category }],
        },
      ],
      limit: 1,
    });

    expect(users.length).to.equal(1);
    for (const user of users) {
      expect(user.group).to.be.ok;
      expect(user.group!.categories).to.be.ok;
    }
  });

  it('should be possible to define a belongsTo include as required with child hasMany with limit and aliases', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setTeam: BelongsToSetAssociationMixin<GroupModel, number>;
      Team?: NonAttribute<GroupModel>;
    }

    const User = sequelize.define<UserModel>('User', {});

    interface GroupModel extends Model<
      InferAttributes<GroupModel>,
      InferCreationAttributes<GroupModel>
    > {
      name: string | null;
      Tags?: NonAttribute<Model[]>;
      setTags: HasManySetAssociationsMixin<Model, number>;
    }

    const Group = sequelize.define<GroupModel>('Group', {
      name: DataTypes.STRING,
    });

    const Category = sequelize.define('Category', {
      category: DataTypes.STRING,
    });

    User.belongsTo(Group, { as: 'Team' });
    Group.hasMany(Category, { as: 'Tags' });

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      groups: Group.bulkCreate([{ name: 'A' }, { name: 'B' }]).then(async () => {
        return Group.findAll();
      }),
      users: User.bulkCreate([{}, {}]).then(async () => {
        return User.findAll();
      }),
      categories: Category.bulkCreate([{}, {}]).then(async () => {
        return Category.findAll();
      }),
    });

    await Promise.all([
      results.users[0].setTeam(results.groups[1]),
      results.users[1].setTeam(results.groups[0]),
      Promise.all(
        results.groups.map(async group => {
          return group.setTags(results.categories);
        }),
      ),
    ]);

    const users = await User.findAll({
      include: [
        {
          model: Group,
          required: true,
          as: 'Team',
          include: [{ model: Category, as: 'Tags' }],
        },
      ],
      limit: 1,
    });

    expect(users.length).to.equal(1);
    for (const user of users) {
      expect(user.Team).to.be.ok;
      expect(user.Team!.Tags).to.be.ok;
    }
  });

  it('should be possible to define a belongsTo include as required with child hasMany which is not required with limit', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setGroup: BelongsToSetAssociationMixin<GroupModel, number>;
      group?: NonAttribute<GroupModel>;
    }

    const User = sequelize.define<UserModel>('User', {});

    interface GroupModel extends Model<
      InferAttributes<GroupModel>,
      InferCreationAttributes<GroupModel>
    > {
      name: string | null;
      categories?: NonAttribute<Model[]>;
      setCategories: HasManySetAssociationsMixin<Model, number>;
    }

    const Group = sequelize.define<GroupModel>('Group', {
      name: DataTypes.STRING,
    });

    const Category = sequelize.define('Category', {
      category: DataTypes.STRING,
    });

    User.belongsTo(Group);
    Group.hasMany(Category);

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      groups: Group.bulkCreate([{ name: 'A' }, { name: 'B' }]).then(async () => {
        return Group.findAll();
      }),
      users: User.bulkCreate([{}, {}]).then(async () => {
        return User.findAll();
      }),
      categories: Category.bulkCreate([{}, {}]).then(async () => {
        return Category.findAll();
      }),
    });

    await Promise.all([
      results.users[0].setGroup(results.groups[1]),
      results.users[1].setGroup(results.groups[0]),
      Promise.all(
        results.groups.map(async group => {
          return group.setCategories(results.categories);
        }),
      ),
    ]);

    const users = await User.findAll({
      include: [
        {
          model: Group,
          required: true,
          include: [{ model: Category, required: false }],
        },
      ],
      limit: 1,
    });

    expect(users.length).to.equal(1);
    for (const user of users) {
      expect(user.group).to.be.ok;
      expect(user.group!.categories).to.be.ok;
    }
  });

  it('should be possible to extend the on clause with a where option on a hasOne include', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setLeaderOf: HasOneSetAssociationMixin<ProjectModel, number>;
      LeaderOf?: NonAttribute<ProjectModel>;
    }

    const User = sequelize.define<UserModel>('User', {});

    interface ProjectModel extends Model<
      InferAttributes<ProjectModel>,
      InferCreationAttributes<ProjectModel>
    > {
      title: string | null;
    }

    const Project = sequelize.define<ProjectModel>('Project', {
      title: DataTypes.STRING,
    });

    User.hasOne(Project, { as: 'LeaderOf' });

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      projects: Project.bulkCreate([{ title: 'Alpha' }, { title: 'Beta' }]).then(async () => {
        return Project.findAll();
      }),
      users: User.bulkCreate([{}, {}]).then(async () => {
        return User.findAll();
      }),
    });

    await Promise.all([
      results.users[1].setLeaderOf(results.projects[1]),
      results.users[0].setLeaderOf(results.projects[0]),
    ]);

    const users = await User.findAll({
      include: [{ model: Project, as: 'LeaderOf', where: { title: 'Beta' } }],
    });

    expect(users.length).to.equal(1);
    expect(users[0].LeaderOf).to.be.ok;
    expect(users[0].LeaderOf!.title).to.equal('Beta');
  });

  it('should be possible to extend the on clause with a where option on a hasMany include with a through model', async () => {
    interface ProductModel extends Model<
      InferAttributes<ProductModel>,
      InferCreationAttributes<ProductModel>
    > {
      title: string | null;
      addTag: BelongsToManyAddAssociationMixin<Model, number>;
      tags?: NonAttribute<Model[]>;
    }

    const Product = sequelize.define<ProductModel>('Product', {
      title: DataTypes.STRING,
    });

    const Tag = sequelize.define('Tag', {
      name: DataTypes.STRING,
    });

    const ProductTag = sequelize.define('ProductTag', {
      priority: DataTypes.INTEGER,
    });

    Product.belongsToMany(Tag, { through: ProductTag });
    Tag.belongsToMany(Product, { through: ProductTag });

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      products: Product.bulkCreate([
        { title: 'Chair' },
        { title: 'Desk' },
        { title: 'Dress' },
      ]).then(async () => {
        return Product.findAll();
      }),
      tags: Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]).then(async () => {
        return Tag.findAll();
      }),
    });

    await Promise.all([
      results.products[0].addTag(results.tags[0], { through: { priority: 1 } }),
      results.products[0].addTag(results.tags[1], { through: { priority: 2 } }),
      results.products[1].addTag(results.tags[1], { through: { priority: 1 } }),
      results.products[2].addTag(results.tags[0], { through: { priority: 3 } }),
      results.products[2].addTag(results.tags[1], { through: { priority: 1 } }),
      results.products[2].addTag(results.tags[2], { through: { priority: 2 } }),
    ]);

    const products = await Product.findAll({
      include: [{ model: Tag, where: { name: 'C' } }],
    });

    expect(products.length).to.equal(1);
    expect(products[0].tags!.length).to.equal(1);
  });

  it('should be possible to extend the on clause with a where option on nested includes', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      id: CreationOptional<number>;
      name: string | null;
      setProducts: HasManySetAssociationsMixin<ProductModel, number>;
      Memberships?: NonAttribute<GroupMemberModel[]>;
      products?: NonAttribute<ProductModel[]>;
    }

    const User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' }>>('User', {
      name: DataTypes.STRING,
    });

    interface ProductModel extends Model<
      InferAttributes<ProductModel>,
      InferCreationAttributes<ProductModel>
    > {
      id: CreationOptional<number>;
      title: string | null;
      setTags: BelongsToManySetAssociationsMixin<Model, number>;
      setCategory: BelongsToSetAssociationMixin<Model, number>;
      prices?: NonAttribute<Model[]>;
    }

    const Product = sequelize.define<ProductModel, InferAttributes<ProductModel, { omit: 'id' }>>(
      'Product',
      {
        title: DataTypes.STRING,
      },
    );

    const Tag = sequelize.define('Tag', {
      name: DataTypes.STRING,
    });

    const Price = sequelize.define('Price', {
      value: DataTypes.FLOAT,
    });

    interface GroupModel extends Model<
      InferAttributes<GroupModel>,
      InferCreationAttributes<GroupModel>
    > {
      id: CreationOptional<number>;
      name: string | null;
    }

    const Group = sequelize.define<GroupModel, InferAttributes<GroupModel, { omit: 'id' }>>(
      'Group',
      {
        name: DataTypes.STRING,
      },
    );

    interface GroupMemberModel extends Model<
      InferAttributes<GroupMemberModel>,
      InferCreationAttributes<GroupMemberModel>
    > {
      rank?: NonAttribute<RankModel>;
    }

    const GroupMember = sequelize.define<GroupMemberModel>('GroupMember', {});

    interface RankModel extends Model<
      InferAttributes<RankModel>,
      InferCreationAttributes<RankModel>
    > {
      id: CreationOptional<number>;
      name: string | null;
      canInvite: CreationOptional<number | null>;
      canRemove: CreationOptional<number | null>;
    }

    const Rank = sequelize.define<RankModel, InferAttributes<RankModel, { omit: 'id' }>>('Rank', {
      name: DataTypes.STRING,
      canInvite: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      canRemove: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
    });

    User.hasMany(Product);
    Product.belongsTo(User);

    Product.belongsToMany(Tag, { through: 'product_tag' });
    Tag.belongsToMany(Product, { through: 'product_tag' });
    Product.belongsTo(Tag, { as: 'Category' });

    Product.hasMany(Price);
    Price.belongsTo(Product);

    User.hasMany(GroupMember, { as: 'Memberships' });
    GroupMember.belongsTo(User);
    GroupMember.belongsTo(Rank);
    GroupMember.belongsTo(Group);
    Group.hasMany(GroupMember, { as: 'Memberships' });

    await sequelize.sync({ force: true });
    const [groups, ranks, tags] = await Promise.all([
      Group.bulkCreate([{ name: 'Developers' }, { name: 'Designers' }]).then(async () =>
        Group.findAll(),
      ),
      Rank.bulkCreate([
        { name: 'Admin', canInvite: 1, canRemove: 1 },
        { name: 'Member', canInvite: 1, canRemove: 0 },
      ]).then(async () => Rank.findAll()),
      Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]).then(async () => Tag.findAll()),
    ]);
    for (const i of [0, 1, 2, 3, 4]) {
      const newUser = await User.create({ name: 'FooBarzz' });

      await Product.bulkCreate([{ title: 'Chair' }, { title: 'Desk' }]);

      const products = await Product.findAll({ order: [['id', 'ASC']] });
      await Promise.all([
        GroupMember.bulkCreate([
          { userId: newUser.id, groupId: groups[0].id, rankId: ranks[0].id },
          { userId: newUser.id, groupId: groups[1].id, rankId: ranks[1].id },
        ]),
        newUser.setProducts([products[i * 2 + 0], products[i * 2 + 1]]),
        products[i * 2 + 0].setTags([tags[0], tags[2]]),
        products[i * 2 + 1].setTags([tags[1]]),
        products[i * 2 + 0].setCategory(tags[1]),
        Price.bulkCreate([
          { productId: products[i * 2 + 0].id, value: 5 },
          { productId: products[i * 2 + 0].id, value: 10 },
          { productId: products[i * 2 + 1].id, value: 5 },
          { productId: products[i * 2 + 1].id, value: 10 },
          { productId: products[i * 2 + 1].id, value: 15 },
          { productId: products[i * 2 + 1].id, value: 20 },
        ]),
      ]);
    }

    const users = await User.findAll({
      include: [
        {
          model: GroupMember,
          as: 'Memberships',
          include: [Group, { model: Rank, where: { name: 'Admin' } }],
        },
        {
          model: Product,
          include: [
            'tags',
            { model: Tag, as: 'Category' },
            {
              model: Price,
              where: {
                value: {
                  [Op.gt]: 15,
                },
              },
            },
          ],
        },
      ],
      order: [['id', 'ASC']],
    });
    expect(users).to.have.length(5);
    for (const user of users) {
      expect(user.Memberships!.length).to.equal(1);
      expect(user.Memberships![0].rank!.name).to.equal('Admin');
      expect(user.products!.length).to.equal(1);
      expect(user.products![0].prices!.length).to.equal(1);
    }
  });

  it('should be possible to use limit and a where with a belongsTo include', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setGroup: BelongsToSetAssociationMixin<GroupModel, number>;
      group?: NonAttribute<GroupModel>;
    }

    const User = sequelize.define<UserModel>('User', {});

    interface GroupModel extends Model<
      InferAttributes<GroupModel>,
      InferCreationAttributes<GroupModel>
    > {
      name: string | null;
    }

    const Group = sequelize.define<GroupModel>('Group', {
      name: DataTypes.STRING,
    });

    User.belongsTo(Group);

    await sequelize.sync({ force: true });

    const results = await promiseProps({
      groups: Group.bulkCreate([{ name: 'A' }, { name: 'B' }]).then(async () => {
        return Group.findAll();
      }),
      users: User.bulkCreate([{}, {}, {}, {}]).then(async () => {
        return User.findAll();
      }),
    });

    await Promise.all([
      results.users[0].setGroup(results.groups[0]),
      results.users[1].setGroup(results.groups[0]),
      results.users[2].setGroup(results.groups[0]),
      results.users[3].setGroup(results.groups[1]),
    ]);

    const users = await User.findAll({
      include: [{ model: Group, where: { name: 'A' } }],
      limit: 2,
    });

    expect(users.length).to.equal(2);

    for (const user of users) {
      expect(user.group!.name).to.equal('A');
    }
  });

  it('should be possible use limit, attributes and a where on a belongsTo with additional hasMany includes', async () => {
    const { Company, Price, Product, Tag } = await fixtureA();

    const products = await Product.findAll({
      attributes: ['id', 'title'],
      include: [
        { model: Company, where: { name: 'NYSE' } },
        { model: Tag, as: 'tags' },
        { model: Price },
      ],
      limit: 3,
      order: [[sequelize.col(`${Product.name}.id`), 'ASC']],
    });

    expect(products.length).to.equal(3);

    for (const product of products) {
      expect(product.company!.name).to.equal('NYSE');
      expect(product.tags!.length).to.be.ok;
      expect(product.prices!.length).to.be.ok;
    }
  });

  it('should be possible to have the primary key in attributes', async () => {
    interface ParentModel extends Model<
      InferAttributes<ParentModel>,
      InferCreationAttributes<ParentModel>
    > {
      id: CreationOptional<number>;

      addChild1: HasManyAddAssociationMixin<Model, number>;
    }

    const Parent = sequelize.define<ParentModel, InferAttributes<ParentModel, { omit: 'id' }>>(
      'Parent',
      {},
    );

    const Child1 = sequelize.define('Child1', {});

    Parent.hasMany(Child1);
    Child1.belongsTo(Parent);

    await sequelize.sync({ force: true });

    const [parent0, child] = await Promise.all([Parent.create(), Child1.create()]);

    await parent0.addChild1(child);
    const parent = parent0;

    await Child1.findOne({
      include: [
        {
          model: Parent,
          attributes: ['id'], // This causes a duplicated entry in the query
          where: {
            id: parent.id,
          },
        },
      ],
    });
  });

  it('should be possible to turn off the attributes for the through table', async () => {
    const { Product, Tag } = await fixtureA();

    const products = await Product.findAll({
      attributes: ['title'],
      include: [{ model: Tag, as: 'tags', through: { attributes: [] }, required: true }],
    });

    expect(products).to.have.length(20);
    for (const product of products) {
      expect(product.tags!.length).to.be.ok;
      for (const tag of product.tags!) {
        expect(tag.get()).not.to.have.property('product_tag');
      }
    }
  });

  it('should be possible to select on columns inside a through table', async () => {
    const { Product, Tag } = await fixtureA();

    const products = await Product.findAll({
      attributes: ['title'],
      include: [
        {
          model: Tag,
          as: 'tags',
          through: {
            where: {
              productId: 3,
            },
          },
          required: true,
        },
      ],
    });

    expect(products).have.length(1);
  });

  it('should be possible to select on columns inside a through table and a limit', async () => {
    const { Product, Tag } = await fixtureA();

    const products = await Product.findAll({
      attributes: ['title'],
      include: [
        {
          model: Tag,
          as: 'tags',
          through: {
            where: {
              productId: 3,
            },
          },
          required: true,
        },
      ],
      limit: 5,
    });

    expect(products).have.length(1);
  });

  // Test case by @eshell
  it('should be possible not to include the main id in the attributes', async () => {
    interface MemberModel extends Model<
      InferAttributes<MemberModel>,
      InferCreationAttributes<MemberModel>
    > {
      id: CreationOptional<number>;
      email: string;
      password: string | null;
      albums?: NonAttribute<Model[]>;
    }

    const Member = sequelize.define<MemberModel>('Member', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      email: {
        type: DataTypes.STRING,
        unique: true,
        allowNull: false,
        validate: {
          isEmail: true,
          notNull: true,
          notEmpty: true,
        },
      },
      password: DataTypes.STRING,
    });

    const Album = sequelize.define('Album', {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      title: {
        type: DataTypes.STRING(25),
        allowNull: false,
      },
    });

    Album.belongsTo(Member);
    Member.hasMany(Album);

    await sequelize.sync({ force: true });
    const members = [];
    const albums = [];
    const memberCount = 20;

    for (let i = 1; i <= memberCount; i++) {
      members.push({
        id: i,
        email: `email${i}@lmu.com`,
        password: `testing${i}`,
      });
      albums.push({
        title: `Album${i}`,
        memberId: i,
      });
    }

    await Member.bulkCreate(members);
    await Album.bulkCreate(albums);

    const members0 = await Member.findAll({
      attributes: ['email'],
      include: [
        {
          model: Album,
        },
      ],
    });

    expect(members0.length).to.equal(20);
    for (const member of members0) {
      expect(member.get('id')).not.to.be.ok;
      expect(member.albums!.length).to.equal(1);
    }
  });

  it('should be possible to use limit and a where on a hasMany with additional includes', async () => {
    const { Company, Price, Product, Tag } = await fixtureA();

    const products = await Product.findAll({
      include: [
        { model: Company },
        { model: Tag, as: 'tags' },
        {
          model: Price,
          where: {
            value: { [Op.gt]: 5 },
          },
        },
      ],
      limit: 6,
      order: [['id', 'ASC']],
    });

    expect(products.length).to.equal(6);

    for (const product of products) {
      expect(product.tags!.length).to.be.ok;
      expect(product.prices!.length).to.be.ok;

      for (const price of product.prices!) {
        expect(price.value).to.be.above(5);
      }
    }
  });

  it('should be possible to use limit and a where on a hasMany with a through model with additional includes', async () => {
    const { Company, Price, Product, Tag } = await fixtureA();

    const products = await Product.findAll({
      include: [
        { model: Company },
        { model: Tag, as: 'tags', where: { name: ['A', 'B', 'C'] } },
        { model: Price },
      ],
      limit: 10,
      order: [['id', 'ASC']],
    });

    expect(products.length).to.equal(10);

    for (const product of products) {
      expect(product.tags!.length).to.be.ok;
      expect(product.prices!.length).to.be.ok;

      for (const tag of product.tags!) {
        expect(['A', 'B', 'C']).to.include(tag.name);
      }
    }
  });

  it('should support including date fields, with the correct timeszone', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      id: CreationOptional<number>;
      dateField: Date | null;
      addGroup: BelongsToManyAddAssociationMixin<GroupModel, number>;
      groups?: NonAttribute<GroupModel[]>;
    }

    const User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' }>>(
      'user',
      {
        dateField: DataTypes.DATE,
      },
      { timestamps: false },
    );

    interface GroupModel extends Model<
      InferAttributes<GroupModel>,
      InferCreationAttributes<GroupModel>
    > {
      dateField: Date | null;
    }

    const Group = sequelize.define<GroupModel>(
      'group',
      {
        dateField: DataTypes.DATE,
      },
      { timestamps: false },
    );

    User.belongsToMany(Group, { through: 'group_user' });
    Group.belongsToMany(User, { through: 'group_user' });

    await sequelize.sync();
    const user = await User.create({ dateField: new Date(Date.UTC(2014, 1, 20)) });
    const group = await Group.create({ dateField: new Date(Date.UTC(2014, 1, 20)) });
    await user.addGroup(group);

    const users = await User.findAll({
      where: {
        id: user.id,
      },
      include: [Group],
    });

    expect(users[0].dateField!.getTime()).to.equal(Date.UTC(2014, 1, 20));
    expect(users[0].groups![0].dateField!.getTime()).to.equal(Date.UTC(2014, 1, 20));
  });

  it('should still pull the main record(s) when an included model is not required and has where restrictions without matches', async () => {
    const A = sequelize.define('a', { name: DataTypes.STRING(40) });

    const B = sequelize.define('b', { name: DataTypes.STRING(40) });

    A.belongsToMany(B, { through: 'a_b' });
    B.belongsToMany(A, { through: 'a_b' });

    await sequelize.sync({ force: true });

    await A.create({
      name: 'Foobar',
    });

    const as = await A.findAll({
      where: { name: 'Foobar' },
      include: [{ model: B, where: { name: 'idontexist' }, required: false }],
    });

    expect(as.length).to.equal(1);
    expect(as[0].get('bs')).deep.equal([]);
  });

  it('should work with paranoid, a main record where, an include where, and a limit', async () => {
    interface PostModel extends Model<
      InferAttributes<PostModel>,
      InferCreationAttributes<PostModel>
    > {
      date: Date | null;
      public: boolean | null;
      createCategory: HasManyCreateAssociationMixin<Model>;
    }

    const Post = sequelize.define<PostModel>(
      'post',
      {
        date: DataTypes.DATE,
        public: DataTypes.BOOLEAN,
      },
      {
        paranoid: true,
      },
    );

    const Category = sequelize.define('category', {
      slug: DataTypes.STRING,
    });

    Post.hasMany(Category);
    Category.belongsTo(Post);

    await sequelize.sync({ force: true });

    const posts0 = await Promise.all([
      Post.create({ public: true }),
      Post.create({ public: true }),
      Post.create({ public: true }),
      Post.create({ public: true }),
    ]);

    await Promise.all(
      posts0.slice(1, 3).map(async post => {
        return post.createCategory({ slug: 'food' });
      }),
    );

    const posts = await Post.findAll({
      limit: 2,
      where: {
        public: true,
      },
      include: [
        {
          model: Category,
          where: {
            slug: 'food',
          },
        },
      ],
    });

    expect(posts.length).to.equal(2);
  });

  it('should work on a nested set of required 1:1 relations', async () => {
    const Person = sequelize.define('Person', {
      name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
    });

    const UserPerson = sequelize.define('UserPerson', {
      personId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },

      rank: {
        type: DataTypes.STRING,
      },
    });

    const User = sequelize.define('User', {
      userPersonId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
      },

      login: {
        type: DataTypes.STRING,
        unique: true,
        allowNull: false,
      },
    });

    UserPerson.belongsTo(Person, {
      foreignKey: {
        allowNull: false,
        onDelete: 'CASCADE',
      },
    });
    Person.hasOne(UserPerson, {
      foreignKey: {
        allowNull: false,
        onDelete: 'CASCADE',
      },
    });

    User.belongsTo(UserPerson, {
      foreignKey: {
        name: 'userPersonId',
        allowNull: false,
        onDelete: 'CASCADE',
      },
    });
    UserPerson.hasOne(User, {
      foreignKey: {
        name: 'userPersonId',
        allowNull: false,
        onDelete: 'CASCADE',
      },
    });

    await sequelize.sync({ force: true });

    await Person.findAll({
      offset: 0,
      limit: 20,
      attributes: ['id', 'name'],
      include: [
        {
          model: UserPerson,
          required: true,
          attributes: ['rank'],
          include: [
            {
              model: User,
              required: true,
              attributes: ['login'],
            },
          ],
        },
      ],
    });
  });

  it('should work with an empty include.where', async () => {
    const User = sequelize.define('User', {});

    const Company = sequelize.define('Company', {});

    const Group = sequelize.define('Group', {});

    User.belongsTo(Company);
    User.belongsToMany(Group, { through: 'UsersGroups' });
    Group.belongsToMany(User, { through: 'UsersGroups' });

    await sequelize.sync({ force: true });

    await User.findAll({
      include: [
        { model: Group, where: {} },
        { model: Company, where: {} },
      ],
    });
  });

  it('should be able to order on the main table and a required belongsTo relation with custom tablenames and limit ', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      lastName: string | null;
      setCompany: BelongsToSetAssociationMixin<CompanyModel, number>;
      company?: NonAttribute<CompanyModel>;
    }

    const User = sequelize.define<UserModel>(
      'User',
      {
        lastName: DataTypes.STRING,
      },
      { tableName: 'dem_users' },
    );

    interface CompanyModel extends Model<
      InferAttributes<CompanyModel>,
      InferCreationAttributes<CompanyModel>
    > {
      rank: number | null;
    }

    const Company = sequelize.define<CompanyModel>(
      'Company',
      {
        rank: DataTypes.INTEGER,
      },
      { tableName: 'dem_companies' },
    );

    User.belongsTo(Company);
    Company.hasMany(User);

    await sequelize.sync({ force: true });

    const [albertsen, zenith, hansen, company1, company2] = await Promise.all([
      User.create({ lastName: 'Albertsen' }),
      User.create({ lastName: 'Zenith' }),
      User.create({ lastName: 'Hansen' }),
      Company.create({ rank: 1 }),
      Company.create({ rank: 2 }),
    ]);

    await Promise.all([
      albertsen.setCompany(company1),
      zenith.setCompany(company2),
      hansen.setCompany(company2),
    ]);

    const users = await User.findAll({
      include: [{ model: Company, required: true }],
      order: [
        [Company, 'rank', 'ASC'],
        ['lastName', 'DESC'],
      ],
      limit: 5,
    });

    expect(users[0].lastName).to.equal('Albertsen');
    expect(users[0].company!.rank).to.equal(1);

    expect(users[1].lastName).to.equal('Zenith');
    expect(users[1].company!.rank).to.equal(2);

    expect(users[2].lastName).to.equal('Hansen');
    expect(users[2].company!.rank).to.equal(2);
  });

  it('should ignore include with attributes: [] (used for aggregates)', async () => {
    const Post = sequelize.define('Post', {
      title: DataTypes.STRING,
    });

    const Comment = sequelize.define('Comment', {
      content: DataTypes.TEXT,
    });

    const PostComments = Post.hasMany(Comment, { as: 'comments' });

    await sequelize.sync({ force: true });

    await Post.create(
      {
        title: Math.random().toString(),
        comments: [
          { content: Math.random().toString() },
          { content: Math.random().toString() },
          { content: Math.random().toString() },
        ],
      },
      {
        include: [PostComments],
      },
    );

    const posts = await Post.findAll({
      attributes: [[sequelize.fn('COUNT', sequelize.col('comments.id')), 'commentCount']],
      include: [{ association: PostComments, attributes: [] }],
      group: ['Post.id'],
    });

    expect(posts.length).to.equal(1);

    const post = posts[0];

    expect(post.get('comments')).not.to.be.ok;
    expect(Number(post.get('commentCount'))).to.equal(3);
  });

  it('should ignore include with attributes: [] and through: { attributes: [] } (used for aggregates)', async () => {
    interface UserModel extends Model {
      name: string | null;
      projects?: Model[];
    }

    const User = sequelize.define<UserModel>('User', {
      name: DataTypes.STRING,
    });

    const Project = sequelize.define('Project', {
      title: DataTypes.STRING,
    });

    User.belongsToMany(Project, { as: 'projects', through: 'UserProject' });
    Project.belongsToMany(User, { as: 'users', through: 'UserProject' });

    await sequelize.sync({ force: true });

    await User.create(
      {
        name: Math.random().toString(),
        projects: [
          { title: Math.random().toString() },
          { title: Math.random().toString() },
          { title: Math.random().toString() },
        ],
      },
      {
        include: [User.associations.projects],
      },
    );

    const users = await User.findAll({
      attributes: [[sequelize.fn('COUNT', sequelize.col('projects.id')), 'projectsCount']],
      include: {
        association: User.associations.projects,
        attributes: [],
        through: { attributes: [] },
      },
      group: ['User.id'],
    });

    expect(users.length).to.equal(1);

    const user = users[0];

    expect(user.projects).not.to.be.ok;
    expect(Number(user.get('projectsCount'))).to.equal(3);
  });

  it('resolves attribute expressions against the included model', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      name: string | null;
      createProject: BelongsToManyCreateAssociationMixin<ProjectModel>;
      projectId: CreationOptional<number | null>;
    }

    const User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'projectId' }>>(
      'User',
      { name: DataTypes.STRING },
    );

    interface ProjectModel extends Model<
      InferAttributes<ProjectModel>,
      InferCreationAttributes<ProjectModel>
    > {
      id: CreationOptional<number>;
      name: string | null;
    }

    const Project = sequelize.define<ProjectModel, InferAttributes<ProjectModel, { omit: 'id' }>>(
      'Project',
      {
        name: { type: DataTypes.STRING, columnName: 'project_name' },
      },
    );
    const projects = User.hasMany(Project, { as: 'projects' });
    await sequelize.sync({ force: true });
    const user = await User.create({ name: 'Alice' });
    const project = await user.createProject({ name: 'demo' });

    const [row] = await User.findAll<UserModel, Record<string, unknown>>({
      raw: true,
      include: {
        association: projects,
        attributes: [
          [sql.fn('UPPER', sql.attribute('name')), 'label'],
          sql`${sql.attribute('id')} AS ${sql.identifier('projectId')}`,
        ],
      },
    });

    expect(row['projects.label']).to.equal('DEMO');
    expect(row.projectId).to.equal(project.id);
  });

  it('should not add primary key when including and aggregating with raw: true', async () => {
    const Post = sequelize.define('Post', {
      title: DataTypes.STRING,
    });

    const Comment = sequelize.define('Comment', {
      content: DataTypes.TEXT,
    });

    const PostComments = Post.hasMany(Comment, { as: 'comments' });

    await sequelize.sync({ force: true });

    await Post.create(
      {
        title: Math.random().toString(),
        comments: [
          { content: Math.random().toString() },
          { content: Math.random().toString() },
          { content: Math.random().toString() },
        ],
      },
      {
        include: [PostComments],
      },
    );

    const posts = await Post.findAll({
      attributes: [],
      include: [
        {
          association: PostComments,
          attributes: [[sequelize.fn('COUNT', sequelize.col('comments.id')), 'commentCount']],
        },
      ],
      raw: true,
    });

    expect(posts.length).to.equal(1);

    const post = posts[0];
    expect(post.id).not.to.be.ok;
    expect(Number.parseInt(post['comments.commentCount'], 10)).to.equal(3);
  });

  it('should return posts with nested include with inner join with a m:n association', async () => {
    const User = sequelize.define('User', {
      username: {
        type: DataTypes.STRING,
        primaryKey: true,
      },
    });

    interface EntityModel extends Model<
      InferAttributes<EntityModel>,
      InferCreationAttributes<EntityModel>
    > {
      entity_id: CreationOptional<number>;
      creator: string;
      votes: CreationOptional<number>;
      addTags: BelongsToManyAddAssociationsMixin<TaggableSentientModel, string>;
      tags?: NonAttribute<TaggableSentientModel[]>;
    }

    const Entity = sequelize.define<EntityModel>('Entity', {
      entity_id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      creator: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      votes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
    });

    interface PostModel extends Model<
      InferAttributes<PostModel>,
      InferCreationAttributes<PostModel>
    > {
      post_id: number;
      entity?: NonAttribute<EntityModel>;
    }

    const Post = sequelize.define<PostModel>('Post', {
      post_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        primaryKey: true,
      },
    });

    interface TaggableSentientModel extends Model<
      InferAttributes<TaggableSentientModel>,
      InferCreationAttributes<TaggableSentientModel>
    > {
      nametag: string;
      EntityTag?: NonAttribute<{ entity_id: number; tag_name: string }>;
    }

    const TaggableSentient = sequelize.define<TaggableSentientModel>('TaggableSentient', {
      nametag: {
        type: DataTypes.STRING,
        primaryKey: true,
      },
    });

    Entity.belongsTo(User, { foreignKey: 'creator', targetKey: 'username' });
    Post.belongsTo(Entity, { foreignKey: 'post_id', targetKey: 'entity_id' });

    Entity.belongsToMany(TaggableSentient, {
      as: 'tags',
      through: { model: 'EntityTag', unique: false },
      foreignKey: 'entity_id',
      otherKey: 'tag_name',
    });

    await sequelize.sync({ force: true });
    await User.create({ username: 'bob' });
    await TaggableSentient.create({ nametag: 'bob' });
    const entity = await Entity.create({ creator: 'bob' });

    await Promise.all([Post.create({ post_id: entity.entity_id }), entity.addTags(['bob'])]);

    const posts = await Post.findAll({
      include: [
        {
          model: Entity,
          required: true,
          include: [
            {
              model: User,
              required: true,
            },
            {
              model: TaggableSentient,
              as: 'tags',
              required: true,
              through: {
                where: {
                  tag_name: ['bob'],
                },
              },
            },
          ],
        },
      ],
      limit: 5,
      offset: 0,
    });

    expect(posts.length).to.equal(1);
    expect(posts[0].entity!.creator).to.equal('bob');
    expect(posts[0].entity!.tags!.length).to.equal(1);
    expect(posts[0].entity!.tags![0].EntityTag!.tag_name).to.equal('bob');
    expect(posts[0].entity!.tags![0].EntityTag!.entity_id).to.equal(posts[0].post_id);
  });

  it('should be able to generate a correct request with inner and outer join', async () => {
    const Customer = sequelize.define('customer', {
      name: DataTypes.STRING,
    });

    const ShippingAddress = sequelize.define('shippingAddress', {
      address: DataTypes.STRING,
      verified: DataTypes.BOOLEAN,
    });

    const Order = sequelize.define('purchaseOrder', {
      description: DataTypes.TEXT,
    });

    const Shipment = sequelize.define('shipment', {
      trackingNumber: DataTypes.STRING,
    });

    Customer.hasMany(ShippingAddress);
    ShippingAddress.belongsTo(Customer);

    Customer.hasMany(Order);
    Order.belongsTo(Customer);

    Shipment.belongsTo(Order);
    Order.hasOne(Shipment);

    await sequelize.sync({ force: true });

    await Shipment.findOne({
      include: [
        {
          model: Order,
          required: true,
          include: [
            {
              model: Customer,
              include: [
                {
                  model: ShippingAddress,
                  where: { verified: true },
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('should be able to generate a correct request for entity with 1:n and m:1 associations and limit', async () => {
    const { Price, Product, User } = await fixtureA();

    const products = await Product.findAll({
      attributes: ['title'],
      include: [{ model: User }, { model: Price }],
      limit: 10,
    });

    expect(products).to.be.an('array');
    expect(products).to.be.lengthOf(10);
    for (const product of products) {
      expect(product.title).to.be.a('string');
      // checking that internally added fields used to handle 'BelongsTo' associations are not leaked to result
      expect(product.userId).to.equal(undefined);
      // checking that included models are on their places
      expect(product.user).to.satisfy((user: unknown) => user === null || user instanceof User);
      expect(product.prices).to.be.an('array');
    }
  });

  it('should allow through model to be paranoid', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      name: string | null;
      setCustomers: BelongsToManySetAssociationsMixin<CustomerModel, number>;
      customers?: NonAttribute<CustomerModel[]>;
    }

    const User = sequelize.define<UserModel>(
      'User',
      { name: DataTypes.STRING },
      { timestamps: false },
    );

    interface CustomerModel extends Model<
      InferAttributes<CustomerModel>,
      InferCreationAttributes<CustomerModel>
    > {
      name: string | null;
      UserCustomer?: NonAttribute<UserCustomerModel>;
    }

    const Customer = sequelize.define<CustomerModel>(
      'Customer',
      { name: DataTypes.STRING },
      { timestamps: false },
    );

    interface UserCustomerModel extends Model<
      InferAttributes<UserCustomerModel>,
      InferCreationAttributes<UserCustomerModel>
    > {
      deletedAt: Date | null;
    }

    const UserCustomer = sequelize.define<
      UserCustomerModel,
      InferAttributes<UserCustomerModel, { omit: 'deletedAt' }>
    >('UserCustomer', {}, { paranoid: true, createdAt: false, updatedAt: false });

    User.belongsToMany(Customer, {
      through: UserCustomer,
      as: 'customers',
      inverse: { as: 'users' },
    });

    await sequelize.sync({ force: true });

    const [user, customer1, customer2] = await Promise.all([
      User.create({ name: 'User 1' }),
      Customer.create({ name: 'Customer 1' }),
      Customer.create({ name: 'Customer 2' }),
    ]);

    await user.setCustomers([customer1]);
    await user.setCustomers([customer2]);
    const users = await User.findAll({ include: Customer });

    expect(users).to.be.an('array');
    expect(users).to.be.lengthOf(1);
    const customers = users[0].customers;

    expect(customers).to.be.an('array');
    expect(customers).to.be.lengthOf(1);

    expect(customers![0].UserCustomer!.deletedAt).not.to.exist;

    const userCustomers = await UserCustomer.findAll({
      paranoid: false,
    });

    expect(userCustomers).to.be.an('array');
    expect(userCustomers).to.be.lengthOf(2);

    const [nonDeletedUserCustomers, deletedUserCustomers] = partition(
      userCustomers,
      userCustomer => !userCustomer.deletedAt,
    );

    expect(nonDeletedUserCustomers).to.be.lengthOf(1);
    expect(deletedUserCustomers).to.be.lengthOf(1);
  });
});
