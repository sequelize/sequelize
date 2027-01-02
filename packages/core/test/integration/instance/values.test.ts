import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Model,
  NonAttribute,
} from '@sequelize/core';
import { Col, DataTypes, Fn } from '@sequelize/core';
import { expect } from 'chai';
import { getTestDialect, sequelize } from '../support.js';

const dialect = getTestDialect();

describe('DAO Values', () => {
  describe('set', () => {
    it("doesn't overwrite generated primary keys", () => {
      const User = sequelize.define('User', {
        name: { type: DataTypes.STRING },
      });

      const user = User.build({ id: 1, name: 'Mick' });

      expect(user.get('id')).to.equal(1);
      expect(user.get('name')).to.equal('Mick');
      user.set({
        id: 2,
        name: 'Jan',
      });
      expect(user.get('id')).to.equal(1);
      expect(user.get('name')).to.equal('Jan');
    });

    it("doesn't overwrite defined primary keys", () => {
      const User = sequelize.define('User', {
        identifier: { type: DataTypes.STRING, primaryKey: true },
      });

      const user = User.build({ identifier: 'identifier' });

      expect(user.get('identifier')).to.equal('identifier');
      user.set('identifier', 'another identifier');
      expect(user.get('identifier')).to.equal('identifier');
    });

    it("doesn't set timestamps", () => {
      const User = sequelize.define('User', {
        identifier: { type: DataTypes.STRING, primaryKey: true },
      });

      const user = User.build(
        {},
        {
          isNewRecord: false,
        },
      );

      user.set({
        createdAt: new Date(2000, 1, 1),
        updatedAt: new Date(2000, 1, 1),
      });

      expect(user.get('createdAt')).not.to.be.ok;
      expect(user.get('updatedAt')).not.to.be.ok;
    });

    it("doesn't set underscored timestamps", () => {
      const User = sequelize.define(
        'User',
        {
          identifier: { type: DataTypes.STRING, primaryKey: true },
        },
        {
          underscored: true,
        },
      );

      const user = User.build(
        {},
        {
          isNewRecord: false,
        },
      );

      user.set({
        created_at: new Date(2000, 1, 1),
        updated_at: new Date(2000, 1, 1),
      });

      expect(user.get('created_at')).not.to.be.ok;
      expect(user.get('updated_at')).not.to.be.ok;
    });

    it('allows use of sequelize.fn and sequelize.col in date and bool fields', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        d: Date | null;
        b: boolean | null;
        always_false: CreationOptional<boolean | null>;
      }

      const User = sequelize.define<UserModel>(
        'User',
        {
          d: DataTypes.DATE,
          b: DataTypes.BOOLEAN,
          always_false: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
          },
        },
        { timestamps: false },
      );

      await User.sync({ force: true });
      const user = await User.create({});
      // Create the user first to set the proper default values. PG does not support column references in insert,
      // so we must create a record with the right value for always_false, then reference it in an update
      const now =
        dialect === 'sqlite3'
          ? sequelize.fn('', sequelize.fn('datetime', 'now'))
          : dialect === 'mssql'
            ? sequelize.fn('', sequelize.fn('getdate'))
            : dialect === 'oracle'
              ? sequelize.fn('', sequelize.literal('SYSDATE'))
              : sequelize.fn('NOW');

      user.set({
        // @ts-expect-error -- TODO: fix Model#set typings to support this syntax
        d: now,
        // @ts-expect-error -- TODO: fix Model#set typings to support this syntax
        b: sequelize.col('always_false'),
      });

      expect(user.get('d')).to.be.instanceof(Fn);
      expect(user.get('b')).to.be.instanceof(Col);

      await user.save();
      await user.reload();
      expect(user.d).to.equalDate(new Date());
      expect(user.b).to.equal(false);
    });

    describe('includes', () => {
      it('should support basic includes', () => {
        interface ProductModel extends Model {
          id: number;
          title: string | null;
          tags?: Model[];
          user?: Model;
        }

        const Product = sequelize.define<ProductModel>('product', {
          title: DataTypes.STRING,
        });

        const Tag = sequelize.define('tag', {
          name: DataTypes.STRING,
        });

        const User = sequelize.define('user', {
          first_name: DataTypes.STRING,
          last_name: DataTypes.STRING,
        });

        Product.hasMany(Tag);
        Product.belongsTo(User);

        const product = Product.build(
          {},
          {
            include: [User, Tag],
          },
        );

        product.set({
          id: 1,
          title: 'Chair',
          tags: [
            { id: 1, name: 'Alpha' },
            { id: 2, name: 'Beta' },
          ],
          user: {
            id: 1,
            first_name: 'Mick',
            last_name: 'Hansen',
          },
        });

        expect(product.tags).to.be.ok;
        expect(product.tags!.length).to.equal(2);
        expect(product.tags![0]).to.be.instanceof(Tag);
        expect(product.user).to.be.ok;
        expect(product.user).to.be.instanceof(User);
      });

      it('should support basic includes (with raw: true)', () => {
        interface ProductModel extends Model<
          InferAttributes<ProductModel>,
          InferCreationAttributes<ProductModel>
        > {
          title: string | null;
          tags?: NonAttribute<Model[]>;
          user?: NonAttribute<Model>;
        }

        const Product = sequelize.define<ProductModel>('Product', {
          title: DataTypes.STRING,
        });

        const Tag = sequelize.define('tag', {
          name: DataTypes.STRING,
        });

        const User = sequelize.define('user', {
          first_name: DataTypes.STRING,
          last_name: DataTypes.STRING,
        });

        Product.hasMany(Tag);
        Product.belongsTo(User);

        const product = Product.build(
          {},
          {
            include: [User, Tag],
          },
        );

        product.set(
          {
            // @ts-expect-error -- TODO: fix Model#set typings to support this syntax
            id: 1,
            title: 'Chair',
            tags: [
              { id: 1, name: 'Alpha' },
              { id: 2, name: 'Beta' },
            ],
            user: {
              id: 1,
              first_name: 'Mick',
              last_name: 'Hansen',
            },
          },
          { raw: true },
        );

        expect(product.tags).to.be.ok;
        expect(product.tags!.length).to.equal(2);
        expect(product.tags![0]).to.be.instanceof(Tag);
        expect(product.user).to.be.ok;
        expect(product.user).to.be.instanceof(User);
      });
    });
  });

  describe('get', () => {
    it('should use custom attribute getters in get(key)', () => {
      const Product = sequelize.define('Product', {
        price: {
          type: DataTypes.FLOAT,
          get(this: Model) {
            return this.dataValues.price * 100;
          },
        },
      });

      const product = Product.build({
        price: 10,
      });
      expect(product.get('price')).to.equal(1000);
    });

    it('should work with save', async () => {
      const Contact = sequelize.define('Contact', {
        first: { type: DataTypes.STRING },
        last: { type: DataTypes.STRING },
        tags: {
          type: DataTypes.STRING,
          // @ts-expect-error -- the second parameter is missing in the types
          get(this: Model, field: string) {
            const val = this.getDataValue(field);

            return JSON.parse(val);
          },
          // @ts-expect-error -- the second parameter is missing in the types
          set(this: Model, val: unknown, field: string) {
            this.setDataValue(field, JSON.stringify(val));
          },
        },
      });

      await sequelize.sync();
      const contact = Contact.build({
        first: 'My',
        last: 'Name',
        tags: ['yes', 'no'],
      });
      expect(contact.get('tags')).to.deep.equal(['yes', 'no']);

      const me = await contact.save();
      expect(me.get('tags')).to.deep.equal(['yes', 'no']);
    });

    describe('plain', () => {
      it('should return plain values when true', () => {
        const Product = sequelize.define('product', {
          title: DataTypes.STRING,
        });

        const User = sequelize.define('user', {
          first_name: DataTypes.STRING,
          last_name: DataTypes.STRING,
        });

        Product.belongsTo(User);

        const product = Product.build(
          {},
          {
            include: [User],
          },
        );

        product.set(
          {
            id: 1,
            title: 'Chair',
            user: {
              id: 1,
              first_name: 'Mick',
              last_name: 'Hansen',
            },
          },
          { raw: true },
        );

        expect(product.get('user', { plain: true })).not.to.be.instanceof(User);
        expect(product.get({ plain: true }).user).not.to.be.instanceof(User);
      });
    });

    describe('clone', () => {
      it('should copy the values', () => {
        const Product = sequelize.define('product', {
          title: DataTypes.STRING,
        });

        const product = Product.build(
          {
            id: 1,
            title: 'Chair',
          },
          { raw: true },
        );

        const values = product.get({ clone: true });
        delete values.title;

        expect(product.get({ clone: true }).title).to.be.ok;
      });
    });
  });

  describe('changed', () => {
    it('should return false if object was built from database', async () => {
      const User = sequelize.define('User', {
        name: { type: DataTypes.STRING },
      });

      await User.sync();
      const user0 = await User.create({ name: 'Jan Meier' });
      expect(user0.changed('name')).to.be.false;
      expect(user0.changed()).not.to.be.ok;
      const [user] = await User.bulkCreate([{ name: 'Jan Meier' }]);
      expect(user.changed('name')).to.be.false;
      expect(user.changed()).not.to.be.ok;
    });

    it('should return true if previous value is different', () => {
      const User = sequelize.define('User', {
        name: { type: DataTypes.STRING },
      });

      const user = User.build({
        name: 'Jan Meier',
      });
      user.set('name', 'Mick Hansen');
      expect(user.changed('name')).to.be.true;
      expect(user.changed()).to.be.ok;
    });

    it('should return false immediately after saving', async () => {
      const User = sequelize.define('User', {
        name: { type: DataTypes.STRING },
      });

      await User.sync();
      const user = User.build({
        name: 'Jan Meier',
      });
      user.set('name', 'Mick Hansen');
      expect(user.changed('name')).to.be.true;
      expect(user.changed()).to.be.ok;

      await user.save();
      expect(user.changed('name')).to.be.false;
      expect(user.changed()).not.to.be.ok;
    });

    it('should be available to a afterUpdate hook', async () => {
      const User = sequelize.define('User', {
        name: { type: DataTypes.STRING },
      });
      let changed: string[] | false = false;

      User.afterUpdate(instance => {
        changed = instance.changed();
      });

      await User.sync({ force: true });

      const user0 = await User.create({
        name: 'Ford Prefect',
      });

      const user = await user0.update({
        name: 'Arthur Dent',
      });

      expect(changed).to.be.ok;
      expect(changed).to.include('name');
      expect(user.changed()).not.to.be.ok;
    });
  });

  describe('previous', () => {
    it('should return an object with the previous values', () => {
      const User = sequelize.define('User', {
        name: { type: DataTypes.STRING },
        title: { type: DataTypes.STRING },
      });

      const user = User.build({
        name: 'Jan Meier',
        title: 'Mr',
      });

      user.set('name', 'Mick Hansen');
      user.set('title', 'Dr');

      expect(user.previous()).to.eql({ name: 'Jan Meier', title: 'Mr' });
    });

    it('should return the previous value', () => {
      const User = sequelize.define('User', {
        name: { type: DataTypes.STRING },
      });

      const user = User.build({
        name: 'Jan Meier',
      });
      user.set('name', 'Mick Hansen');

      expect(user.previous('name')).to.equal('Jan Meier');
      expect(user.get('name')).to.equal('Mick Hansen');
    });
  });
});
