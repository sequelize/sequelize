import type {
  BelongsToManyAddAssociationMixin,
  BelongsToManySetAssociationsMixin,
  BelongsToSetAssociationMixin,
  CreationOptional,
  HasManySetAssociationsMixin,
  HasOneSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  NonAttribute,
  Order,
} from '@sequelize/core';
/* eslint-disable no-await-in-loop */
import { DataTypes, Op } from '@sequelize/core';
import { expect } from 'chai';
import promiseProps from 'p-props';
import { sequelize } from '../support.js';
import { createChain } from './create-chain.js';

const dialect = sequelize.dialect;

const sortById = function (a: { id: number }, b: { id: number }) {
  return a.id < b.id ? -1 : 1;
};

describe('Includes with schemas', () => {
  if (!dialect.supports.schemas) {
    return;
  }

  describe('findAll', () => {
    async function fixtureA() {
      await sequelize.dropSchema('account');
      await sequelize.createSchema('account');

      interface AccUserModel extends Model<
        InferAttributes<AccUserModel>,
        InferCreationAttributes<AccUserModel>
      > {
        id: CreationOptional<number>;

        setProducts: HasManySetAssociationsMixin<ProductModel, number>;
      }

      const AccUser = sequelize.define<AccUserModel, InferAttributes<AccUserModel, { omit: 'id' }>>(
        'AccUser',
        {},
        { schema: 'account' },
      );

      interface CompanyModel extends Model {
        name: string | null;
      }

      const Company = sequelize.define<CompanyModel>(
        'Company',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      interface ProductModel extends Model<
        InferAttributes<ProductModel>,
        InferCreationAttributes<ProductModel>
      > {
        id: CreationOptional<number>;
        title: string | null;
        setTags: BelongsToManySetAssociationsMixin<Model, number>;
        setCategory: BelongsToSetAssociationMixin<Model, number>;
        setCompany: BelongsToSetAssociationMixin<Model, number>;
        company?: NonAttribute<CompanyModel>;
        prices?: NonAttribute<PriceModel[]>;
        tags?: NonAttribute<TagModel[]>;
      }

      const Product = sequelize.define<ProductModel, InferAttributes<ProductModel, { omit: 'id' }>>(
        'Product',
        {
          title: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      interface TagModel extends Model {
        name: string | null;
      }

      const Tag = sequelize.define<TagModel>(
        'Tag',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      interface PriceModel extends Model {
        value: number | null;
      }

      const Price = sequelize.define<PriceModel>(
        'Price',
        {
          value: DataTypes.FLOAT,
        },
        { schema: 'account' },
      );

      const Customer = sequelize.define(
        'Customer',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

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
        { schema: 'account' },
      );

      const GroupMember = sequelize.define('GroupMember', {}, { schema: 'account' });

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

      const Rank = sequelize.define<RankModel, InferAttributes<RankModel, { omit: 'id' }>>(
        'Rank',
        {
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
        },
        { schema: 'account' },
      );

      AccUser.hasMany(Product);
      Product.belongsTo(AccUser);

      Product.belongsToMany(Tag, { through: 'product_tag' });
      Tag.belongsToMany(Product, { through: 'product_tag' });
      Product.belongsTo(Tag, { as: 'Category' });
      Product.belongsTo(Company);

      Product.hasMany(Price);
      Price.belongsTo(Product);

      AccUser.hasMany(GroupMember, { as: 'Memberships' });
      GroupMember.belongsTo(AccUser);
      GroupMember.belongsTo(Rank);
      GroupMember.belongsTo(Group);
      Group.hasMany(GroupMember, { as: 'Memberships' });

      await sequelize.sync({ force: true });
      const [groups, companies, ranks, tags] = await Promise.all([
        Group.bulkCreate([
          { name: 'Developers' },
          { name: 'Designers' },
          { name: 'Managers' },
        ]).then(async () => Group.findAll()),
        Company.bulkCreate([
          { name: 'Sequelize' },
          { name: 'Coca Cola' },
          { name: 'Bonanza' },
          { name: 'NYSE' },
          { name: 'Coshopr' },
        ]).then(async () => Company.findAll()),
        Rank.bulkCreate([
          { name: 'Admin', canInvite: 1, canRemove: 1, canPost: 1 },
          { name: 'Trustee', canInvite: 1, canRemove: 0, canPost: 1 },
          { name: 'Member', canInvite: 1, canRemove: 0, canPost: 0 },
        ]).then(async () => Rank.findAll()),
        Tag.bulkCreate([
          { name: 'A' },
          { name: 'B' },
          { name: 'C' },
          { name: 'D' },
          { name: 'E' },
        ]).then(async () => Tag.findAll()),
      ]);
      for (const i of [0, 1, 2, 3, 4]) {
        const [user, products] = await Promise.all([
          AccUser.create(),
          Product.bulkCreate([
            { title: 'Chair' },
            { title: 'Desk' },
            { title: 'Bed' },
            { title: 'Pen' },
            { title: 'Monitor' },
          ]).then(async () => Product.findAll({ order: [['id', 'ASC']] })),
        ]);
        const groupMembers = [
          { accUserId: user.id, GroupId: groups[0].id, rankId: ranks[0].id },
          { accUserId: user.id, GroupId: groups[1].id, rankId: ranks[2].id },
        ];
        if (i < 3) {
          groupMembers.push({ accUserId: user.id, GroupId: groups[2].id, rankId: ranks[1].id });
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
        AccUser,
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

    beforeEach(async () => {
      await sequelize.createSchema('account');
    });

    it('should support an include with multiple different association types', async () => {
      await sequelize.dropSchema('account');
      await sequelize.createSchema('account');

      interface AccUserModel extends Model<
        InferAttributes<AccUserModel>,
        InferCreationAttributes<AccUserModel>
      > {
        id: CreationOptional<number>;

        setProducts: HasManySetAssociationsMixin<ProductModel, number>;
        Memberships?: NonAttribute<GroupMemberModel[]>;
        products?: NonAttribute<ProductModel[]>;
      }

      const AccUser = sequelize.define<AccUserModel, InferAttributes<AccUserModel, { omit: 'id' }>>(
        'AccUser',
        {},
        { schema: 'account' },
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
        { schema: 'account' },
      );

      const Tag = sequelize.define(
        'Tag',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      const Price = sequelize.define(
        'Price',
        {
          value: DataTypes.FLOAT,
        },
        { schema: 'account' },
      );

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
        { schema: 'account' },
      );

      interface GroupMemberModel extends Model {
        id: number;
        group?: GroupModel;
        rank?: RankModel;
      }

      const GroupMember = sequelize.define<GroupMemberModel>(
        'GroupMember',
        {},
        { schema: 'account' },
      );

      interface RankModel extends Model<
        InferAttributes<RankModel>,
        InferCreationAttributes<RankModel>
      > {
        id: CreationOptional<number>;
        name: string | null;
        canInvite: CreationOptional<number | null>;
        canRemove: CreationOptional<number | null>;
      }

      const Rank = sequelize.define<RankModel, InferAttributes<RankModel, { omit: 'id' }>>(
        'Rank',
        {
          name: DataTypes.STRING,
          canInvite: {
            type: DataTypes.INTEGER,
            defaultValue: 0,
          },
          canRemove: {
            type: DataTypes.INTEGER,
            defaultValue: 0,
          },
        },
        { schema: 'account' },
      );

      AccUser.hasMany(Product);
      Product.belongsTo(AccUser);

      Product.belongsToMany(Tag, { through: 'product_tag' });
      Tag.belongsToMany(Product, { through: 'product_tag' });
      Product.belongsTo(Tag, { as: 'Category' });

      Product.hasMany(Price);
      Price.belongsTo(Product);

      AccUser.hasMany(GroupMember, { as: 'Memberships' });
      GroupMember.belongsTo(AccUser);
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
        Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]).then(async () =>
          Tag.findAll(),
        ),
      ]);
      for (const i of [0, 1, 2, 3, 4]) {
        const [user, products] = await Promise.all([
          AccUser.create(),
          Product.bulkCreate([{ title: 'Chair' }, { title: 'Desk' }]).then(async () =>
            Product.findAll({ order: [['id', 'ASC']] }),
          ),
        ]);
        await Promise.all([
          GroupMember.bulkCreate([
            { accUserId: user.id, groupId: groups[0].id, rankId: ranks[0].id },
            { accUserId: user.id, groupId: groups[1].id, rankId: ranks[1].id },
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

        // @ts-expect-error -- TODO: attributes are missing in the types
        const order: Order = [[AccUser.getAttributes().id, 'ASC']];
        const users = await AccUser.findAll({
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
          order,
        });

        expect(users).to.have.length(i + 1);
        for (const foundUser of users) {
          expect(foundUser.Memberships).to.be.ok;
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

      const A = sequelize.define<AModel>('a', {}, { schema: 'account' });

      interface BModel extends Model<InferAttributes<BModel>, InferCreationAttributes<BModel>> {
        c?: NonAttribute<CModel>;
      }

      const B = sequelize.define<BModel>('b', {}, { schema: 'account' });

      interface CModel extends Model<InferAttributes<CModel>, InferCreationAttributes<CModel>> {
        d?: NonAttribute<DModel>;
      }

      const C = sequelize.define<CModel>('c', {}, { schema: 'account' });

      interface DModel extends Model<InferAttributes<DModel>, InferCreationAttributes<DModel>> {
        e?: NonAttribute<EModel>;
      }

      const D = sequelize.define<DModel>('d', {}, { schema: 'account' });

      interface EModel extends Model<InferAttributes<EModel>, InferCreationAttributes<EModel>> {
        f?: NonAttribute<FModel>;
      }

      const E = sequelize.define<EModel>('e', {}, { schema: 'account' });

      interface FModel extends Model<InferAttributes<FModel>, InferCreationAttributes<FModel>> {
        g?: NonAttribute<GModel>;
      }

      const F = sequelize.define<FModel>('f', {}, { schema: 'account' });

      interface GModel extends Model<InferAttributes<GModel>, InferCreationAttributes<GModel>> {
        h?: NonAttribute<Model>;
      }

      const G = sequelize.define<GModel>('g', {}, { schema: 'account' });

      const H = sequelize.define('h', {}, { schema: 'account' });

      A.belongsTo(B);
      const chain = [
        B.belongsTo(C),
        C.belongsTo(D),
        D.belongsTo(E),
        E.belongsTo(F),
        F.belongsTo(G),
        G.belongsTo(H),
      ];

      await sequelize.sync();
      await A.bulkCreate([{}, {}, {}, {}, {}, {}, {}, {}]);
      const b = await B.create();
      await createChain(b, chain);

      let as = await A.findAll();
      await Promise.all(as.map(async a => a.setB(b)));
      as = await A.findAll({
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

    it('should support ordering with only belongsTo includes', async () => {
      interface SpecialUserModel extends Model<
        InferAttributes<SpecialUserModel>,
        InferCreationAttributes<SpecialUserModel>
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
        SpecialUserModel,
        InferAttributes<SpecialUserModel, { omit: 'itemA_id' | 'itemB_id' }>
      >('SpecialUser', {}, { schema: 'account' });

      interface ItemModel extends Model<
        InferAttributes<ItemModel>,
        InferCreationAttributes<ItemModel>
      > {
        test: string | null;
      }

      const Item = sequelize.define<ItemModel>(
        'Item',
        { test: DataTypes.STRING },
        { schema: 'account' },
      );

      interface OrderModel extends Model<
        InferAttributes<OrderModel>,
        InferCreationAttributes<OrderModel>
      > {
        position: number | null;
      }

      const Order = sequelize.define<OrderModel>(
        'Order',
        { position: DataTypes.INTEGER },
        { schema: 'account' },
      );

      User.belongsTo(Item, { as: 'itemA', foreignKey: 'itemA_id' });
      User.belongsTo(Item, { as: 'itemB', foreignKey: 'itemB_id' });
      User.belongsTo(Order);

      await sequelize.sync();

      await Promise.all([
        User.bulkCreate([{}, {}, {}]),
        Item.bulkCreate([{ test: 'abc' }, { test: 'def' }, { test: 'ghi' }, { test: 'jkl' }]),
        Order.bulkCreate([{ position: 2 }, { position: 3 }, { position: 1 }]),
      ]);

      const [users, items, orders] = await Promise.all([
        User.findAll(),
        Item.findAll({ order: ['id'] }),
        Order.findAll({ order: ['id'] }),
      ]);

      await Promise.all([
        users[0].setItemA(items[0]),
        users[0].setItemB(items[1]),
        users[0].setOrder(orders[2]),
        users[1].setItemA(items[2]),
        users[1].setItemB(items[3]),
        users[1].setOrder(orders[1]),
        users[2].setItemA(items[0]),
        users[2].setItemB(items[3]),
        users[2].setOrder(orders[0]),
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

      const Product = sequelize.define<ProductModel>(
        'Product',
        {
          title: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      interface TagModel extends Model<
        InferAttributes<TagModel>,
        InferCreationAttributes<TagModel>
      > {
        name: string | null;
        ProductTag?: NonAttribute<ProductTagModel>;
      }

      const Tag = sequelize.define<TagModel>(
        'Tag',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      interface ProductTagModel extends Model<
        InferAttributes<ProductTagModel>,
        InferCreationAttributes<ProductTagModel>
      > {
        priority: number | null;
      }

      const ProductTag = sequelize.define<ProductTagModel>(
        'ProductTag',
        {
          priority: DataTypes.INTEGER,
        },
        { schema: 'account' },
      );

      Product.belongsToMany(Tag, { through: ProductTag });
      Tag.belongsToMany(Product, { through: ProductTag });

      await sequelize.sync({ force: true });

      await Promise.all([
        Product.bulkCreate([{ title: 'Chair' }, { title: 'Desk' }, { title: 'Dress' }]),
        Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]),
      ]);

      const [products0, tags] = await Promise.all([Product.findAll(), Tag.findAll()]);

      await Promise.all([
        products0[0].addTag(tags[0], { through: { priority: 1 } }),
        products0[0].addTag(tags[1], { through: { priority: 2 } }),
        products0[1].addTag(tags[1], { through: { priority: 1 } }),
        products0[2].addTag(tags[0], { through: { priority: 3 } }),
        products0[2].addTag(tags[1], { through: { priority: 1 } }),
        products0[2].addTag(tags[2], { through: { priority: 2 } }),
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

      const User = sequelize.define<UserModel>('User', {}, { schema: 'account' });

      const Group = sequelize.define('Group', {}, { schema: 'account' });

      User.belongsTo(Group);

      await sequelize.sync({ force: true });

      await Promise.all([Group.bulkCreate([{}, {}]), User.bulkCreate([{}, {}, {}])]);

      const [groups, users0] = await Promise.all([Group.findAll(), User.findAll()]);

      await users0[2].setGroup(groups[1]);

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

      const User = sequelize.define<UserModel>('User', {}, { schema: 'account' });

      interface GroupModel extends Model<
        InferAttributes<GroupModel>,
        InferCreationAttributes<GroupModel>
      > {
        name: string | null;
      }

      const Group = sequelize.define<GroupModel>(
        'Group',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      User.belongsTo(Group);

      await sequelize.sync({ force: true });

      await Promise.all([
        Group.bulkCreate([{ name: 'A' }, { name: 'B' }]),
        User.bulkCreate([{}, {}]),
      ]);

      const [groups, users0] = await Promise.all([Group.findAll(), User.findAll()]);

      await Promise.all([users0[0].setGroup(groups[1]), users0[1].setGroup(groups[0])]);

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

      const User = sequelize.define<UserModel>('User', {}, { schema: 'account' });

      const Group = sequelize.define(
        'Group',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      User.belongsTo(Group);

      await sequelize.sync({ force: true });

      await Promise.all([
        Group.bulkCreate([{ name: 'A' }, { name: 'B' }]),
        User.bulkCreate([{}, {}]),
      ]);

      const [groups, users0] = await Promise.all([Group.findAll(), User.findAll()]);

      await Promise.all([users0[0].setGroup(groups[1]), users0[1].setGroup(groups[0])]);

      const users = await User.findAll({
        include: [{ model: Group, required: true }],
      });

      expect(users).to.have.length(2);
      for (const user of users) {
        expect(user.group).to.be.ok;
      }
    });

    it('should be possible to define a belongsTo include as required with child hasMany with limit', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        setGroup: BelongsToSetAssociationMixin<GroupModel, number>;
        group?: NonAttribute<GroupModel>;
      }

      const User = sequelize.define<UserModel>('User', {}, { schema: 'account' });

      interface GroupModel extends Model<
        InferAttributes<GroupModel>,
        InferCreationAttributes<GroupModel>
      > {
        name: string | null;
        setCategories: HasManySetAssociationsMixin<Model, number>;
        categories?: NonAttribute<Model[]>;
      }

      const Group = sequelize.define<GroupModel>(
        'Group',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      const Category = sequelize.define(
        'Category',
        {
          category: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      User.belongsTo(Group);
      Group.hasMany(Category);

      await sequelize.sync({ force: true });

      await Promise.all([
        Group.bulkCreate([{ name: 'A' }, { name: 'B' }]),
        User.bulkCreate([{}, {}]),
        Category.bulkCreate([{}, {}]),
      ]);

      const [groups, users0, categories] = await Promise.all([
        Group.findAll(),
        User.findAll(),
        Category.findAll(),
      ]);

      const promises = [users0[0].setGroup(groups[1]), users0[1].setGroup(groups[0])];
      for (const group of groups) {
        promises.push(group.setCategories(categories));
      }

      await Promise.all(promises);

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

      const User = sequelize.define<UserModel>('User', {}, { schema: 'account' });

      interface GroupModel extends Model<
        InferAttributes<GroupModel>,
        InferCreationAttributes<GroupModel>
      > {
        name: string | null;
        setTags: HasManySetAssociationsMixin<Model, number>;
        Tags?: NonAttribute<Model[]>;
      }

      const Group = sequelize.define<GroupModel>(
        'Group',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      const Category = sequelize.define(
        'Category',
        {
          category: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      User.belongsTo(Group, { as: 'Team' });
      Group.hasMany(Category, { as: 'Tags' });

      await sequelize.sync({ force: true });

      await Promise.all([
        Group.bulkCreate([{ name: 'A' }, { name: 'B' }]),
        User.bulkCreate([{}, {}]),
        Category.bulkCreate([{}, {}]),
      ]);

      const [groups, users0, categories] = await Promise.all([
        Group.findAll(),
        User.findAll(),
        Category.findAll(),
      ]);

      const promises = [users0[0].setTeam(groups[1]), users0[1].setTeam(groups[0])];
      for (const group of groups) {
        promises.push(group.setTags(categories));
      }

      await Promise.all(promises);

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

      const User = sequelize.define<UserModel>('User', {}, { schema: 'account' });

      interface GroupModel extends Model<
        InferAttributes<GroupModel>,
        InferCreationAttributes<GroupModel>
      > {
        name: string | null;
        setCategories: HasManySetAssociationsMixin<Model, number>;
        categories?: NonAttribute<Model[]>;
      }

      const Group = sequelize.define<GroupModel>(
        'Group',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      const Category = sequelize.define(
        'Category',
        {
          category: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      User.belongsTo(Group);
      Group.hasMany(Category);

      await sequelize.sync({ force: true });

      await Promise.all([
        Group.bulkCreate([{ name: 'A' }, { name: 'B' }]),
        User.bulkCreate([{}, {}]),
        Category.bulkCreate([{}, {}]),
      ]);

      const [groups, users0, categories] = await Promise.all([
        Group.findAll(),
        User.findAll(),
        Category.findAll(),
      ]);

      const promises = [users0[0].setGroup(groups[1]), users0[1].setGroup(groups[0])];
      for (const group of groups) {
        promises.push(group.setCategories(categories));
      }

      await Promise.all(promises);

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

      const User = sequelize.define<UserModel>('User', {}, { schema: 'account' });

      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        title: string | null;
      }

      const Project = sequelize.define<ProjectModel>(
        'Project',
        {
          title: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      User.hasOne(Project, { as: 'LeaderOf' });

      await sequelize.sync({ force: true });

      await Promise.all([
        Project.bulkCreate([{ title: 'Alpha' }, { title: 'Beta' }]),
        User.bulkCreate([{}, {}]),
      ]);

      const [projects, users0] = await Promise.all([Project.findAll(), User.findAll()]);

      await Promise.all([users0[1].setLeaderOf(projects[1]), users0[0].setLeaderOf(projects[0])]);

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

      const Product = sequelize.define<ProductModel>(
        'Product',
        {
          title: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      const Tag = sequelize.define(
        'Tag',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      const ProductTag = sequelize.define(
        'ProductTag',
        {
          priority: DataTypes.INTEGER,
        },
        { schema: 'account' },
      );

      Product.belongsToMany(Tag, { through: ProductTag });
      Tag.belongsToMany(Product, { through: ProductTag });

      await sequelize.sync({ force: true });

      await Promise.all([
        Product.bulkCreate([{ title: 'Chair' }, { title: 'Desk' }, { title: 'Dress' }]),
        Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]),
      ]);

      const [products0, tags] = await Promise.all([Product.findAll(), Tag.findAll()]);

      await Promise.all([
        products0[0].addTag(tags[0], { through: { priority: 1 } }),
        products0[0].addTag(tags[1], { through: { priority: 2 } }),
        products0[1].addTag(tags[1], { through: { priority: 1 } }),
        products0[2].addTag(tags[0], { through: { priority: 3 } }),
        products0[2].addTag(tags[1], { through: { priority: 1 } }),
        products0[2].addTag(tags[2], { through: { priority: 2 } }),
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

      const User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' }>>(
        'User',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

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
        { schema: 'account' },
      );

      const Tag = sequelize.define(
        'Tag',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

      const Price = sequelize.define(
        'Price',
        {
          value: DataTypes.FLOAT,
        },
        { schema: 'account' },
      );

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
        { schema: 'account' },
      );

      interface GroupMemberModel extends Model<
        InferAttributes<GroupMemberModel>,
        InferCreationAttributes<GroupMemberModel>
      > {
        rank?: NonAttribute<RankModel>;
      }

      const GroupMember = sequelize.define<GroupMemberModel>(
        'GroupMember',
        {},
        { schema: 'account' },
      );

      interface RankModel extends Model<
        InferAttributes<RankModel>,
        InferCreationAttributes<RankModel>
      > {
        id: CreationOptional<number>;
        name: string | null;
        canInvite: CreationOptional<number | null>;
        canRemove: CreationOptional<number | null>;
      }

      const Rank = sequelize.define<RankModel, InferAttributes<RankModel, { omit: 'id' }>>(
        'Rank',
        {
          name: DataTypes.STRING,
          canInvite: {
            type: DataTypes.INTEGER,
            defaultValue: 0,
          },
          canRemove: {
            type: DataTypes.INTEGER,
            defaultValue: 0,
          },
        },
        { schema: 'account' },
      );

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
        Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]).then(async () =>
          Tag.findAll(),
        ),
      ]);
      for (const i of [0, 1, 2, 3, 4]) {
        const [user, products] = await Promise.all([
          User.create({ name: 'FooBarzz' }),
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
        expect(users).to.have.length(i + 1);
        for (const foundUser of users) {
          expect(foundUser.Memberships!.length).to.equal(1);
          expect(foundUser.Memberships![0].rank!.name).to.equal('Admin');
          expect(foundUser.products!.length).to.equal(1);
          expect(foundUser.products![0].prices!.length).to.equal(1);
        }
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

      const User = sequelize.define<UserModel>('User', {}, { schema: 'account' });

      interface GroupModel extends Model<
        InferAttributes<GroupModel>,
        InferCreationAttributes<GroupModel>
      > {
        name: string | null;
      }

      const Group = sequelize.define<GroupModel>(
        'Group',
        {
          name: DataTypes.STRING,
        },
        { schema: 'account' },
      );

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
        results.users[1].setGroup(results.groups[0]),
        results.users[2].setGroup(results.groups[0]),
        results.users[3].setGroup(results.groups[1]),
        results.users[0].setGroup(results.groups[0]),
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
        attributes: ['title'],
        include: [
          { model: Company, where: { name: 'NYSE' } },
          { model: Tag, as: 'tags' },
          { model: Price },
        ],
        limit: 3,
        order: [['id', 'ASC']],
      });

      expect(products.length).to.equal(3);

      for (const product of products) {
        expect(product.company!.name).to.equal('NYSE');
        expect(product.tags!.length).to.be.ok;
        expect(product.prices!.length).to.be.ok;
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

    it('should support including date fields, with the correct timezone', async () => {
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
        { timestamps: false, schema: 'account' },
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
        { timestamps: false, schema: 'account' },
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
  });

  describe('findOne', () => {
    it('should work with schemas', async () => {
      const UserModel = sequelize.define(
        'User',
        {
          Id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
          },
          Name: DataTypes.STRING,
          UserType: DataTypes.INTEGER,
          Email: DataTypes.STRING,
          PasswordHash: DataTypes.STRING,
          Enabled: {
            type: DataTypes.BOOLEAN,
          },
          CreatedDatetime: DataTypes.DATE,
          UpdatedDatetime: DataTypes.DATE,
        },
        {
          schema: 'hero',
          tableName: 'User',
          timestamps: false,
        },
      );

      const UserIdColumn = { type: DataTypes.INTEGER, references: { model: UserModel, key: 'Id' } };

      const ResumeModel = sequelize.define(
        'Resume',
        {
          Id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
          },
          UserId: UserIdColumn,
          Name: DataTypes.STRING,
          Contact: DataTypes.STRING,
          School: DataTypes.STRING,
          WorkingAge: DataTypes.STRING,
          Description: DataTypes.STRING,
          PostType: DataTypes.INTEGER,
          RefreshDatetime: DataTypes.DATE,
          CreatedDatetime: DataTypes.DATE,
        },
        {
          schema: 'hero',
          tableName: 'resume',
          timestamps: false,
        },
      );

      UserModel.hasOne(ResumeModel, {
        foreignKey: 'UserId',
        as: 'Resume',
      });

      ResumeModel.belongsTo(UserModel, {
        foreignKey: 'UserId',
      });

      await sequelize.createSchema('hero');
      await sequelize.sync({ force: true });

      await UserModel.findOne({
        where: {
          Id: 1,
        },
        include: [
          {
            model: ResumeModel,
            as: 'Resume',
          },
        ],
      });
    });
  });
});
