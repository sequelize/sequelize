import type {
  BelongsToManyAddAssociationMixin,
  BelongsToManyCreateAssociationMixin,
  BelongsToManyGetAssociationsMixin,
  BelongsToManySetAssociationsMixin,
  BelongsToSetAssociationMixin,
  CreationOptional,
  HasManyAddAssociationsMixin,
  HasManyCreateAssociationMixin,
  HasManyGetAssociationsMixin,
  HasManySetAssociationsMixin,
  HasOneSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
  NonAttribute,
  Order,
} from '@sequelize/core';
import { and, DataTypes, or, Sequelize } from '@sequelize/core';
import { expect } from 'chai';
import omit from 'lodash/omit.js';
import promiseProps from 'p-props';
import { getTestDialect, sequelize } from './support.js';

const dialect = getTestDialect();

function sortById(a: { id: number }, b: { id: number }) {
  return a.id < b.id ? -1 : 1;
}

describe('Include', () => {
  describe('find', () => {
    it('supports a model+alias includeable', async () => {
      const Company = sequelize.define('Company', {});

      const User = sequelize.define('User', {});

      User.belongsTo(Company, { as: 'Employer' });

      await sequelize.sync({ force: true });
      await User.create();

      const user = await User.findOne({
        include: [{ model: Company, as: 'Employer' }],
      });

      expect(user).to.be.ok;
    });

    it('supports an alias includeable', async () => {
      const Company = sequelize.define('Company', {});

      const User = sequelize.define('User', {});

      User.belongsTo(Company, { as: 'Employer' });

      await sequelize.sync({ force: true });
      await User.create();

      const user = await User.findOne({
        include: [{ as: 'Employer' }],
      });

      expect(user).to.be.ok;
    });

    it('supports a model includeable if only one association has the model as its target', async () => {
      const Company = sequelize.define('Company', {});

      const User = sequelize.define('User', {});

      User.belongsTo(Company, { as: 'Employer' });

      await sequelize.sync({ force: true });
      await User.create();

      const user = await User.findOne({
        include: [Company],
      });

      expect(user).to.be.ok;
    });

    it('rejects a model includeable if more than one association has the model as its target', async () => {
      const Company = sequelize.define('Company', {});

      const User = sequelize.define('User', {});

      User.belongsTo(Company, { as: 'Employer' });
      User.belongsTo(Company, { as: 'SecondaryEmployer' });

      await expect(User.findOne({ include: [Company] })).to.be.rejectedWith(
        `
Ambiguous Include received:
You're trying to include the model "Company", but is associated to "User" multiple times.

Instead of specifying a Model, either:
1. pass one of the Association object (available in "User.associations") in the "association" option, e.g.:
   include: {
     association: User.associations.Employer,
   },

2. pass the name of one of the associations in the "association" option, e.g.:
   include: {
     association: 'Employer',
   },
`.trim(),
      );
    });

    it('supports a belongsTo association reference includeable', async () => {
      const Company = sequelize.define('Company', {});

      const User = sequelize.define('User', {});
      const Employer = User.belongsTo(Company, { as: 'Employer' });

      await sequelize.sync({ force: true });
      await User.create();

      const user = await User.findOne({
        include: [Employer],
      });

      expect(user).to.be.ok;
    });

    it('should support to use associations with Sequelize.col', async () => {
      const Table1 = sequelize.define('Table1');

      const Table2 = sequelize.define('Table2');

      const Table3 = sequelize.define('Table3', { value: DataTypes.INTEGER });
      Table1.hasOne(Table2, { foreignKey: 'Table1Id' });
      Table2.hasMany(Table3, { as: 'Tables3', foreignKey: 'Table2Id' });

      await sequelize.sync({ force: true });
      const table1 = await Table1.create();

      const table2 = await Table2.create({
        Table1Id: table1.get('id'),
      });

      await Table3.bulkCreate(
        [
          {
            Table2Id: table2.get('id'),
            value: 5,
          },
          {
            Table2Id: table2.get('id'),
            value: 7,
          },
        ],
        {
          validate: true,
        },
      );

      const result = await Table1.findAll({
        raw: true,
        attributes: [[Sequelize.fn('SUM', Sequelize.col('table2.Tables3.value')), 'sum']],
        include: [
          {
            model: Table2,
            attributes: [],
            include: [
              {
                model: Table3,
                as: 'Tables3',
                attributes: [],
              },
            ],
          },
        ],
      });

      expect(result.length).to.equal(1);
      expect(Number.parseInt(result[0].sum, 10)).to.eq(12);
    });

    it('should support a belongsTo association reference with a where', async () => {
      const Company = sequelize.define('Company', { name: DataTypes.STRING });

      const User = sequelize.define('User', {});
      const Employer = User.belongsTo(Company, { as: 'Employer', foreignKey: 'employerId' });

      await sequelize.sync({ force: true });

      const company = await Company.create({
        name: 'CyberCorp',
      });

      await User.create({
        employerId: company.get('id'),
      });

      const user = await User.findOne({
        include: [{ association: Employer, where: { name: 'CyberCorp' } }],
      });

      expect(user).to.be.ok;
    });

    it('should support a empty hasOne include', async () => {
      interface CompanyModel extends Model<
        InferAttributes<CompanyModel>,
        InferCreationAttributes<CompanyModel>
      > {
        CEO?: NonAttribute<Model>;
      }

      const Company = sequelize.define<CompanyModel>('Company', {});

      const Person = sequelize.define('Person', {});

      Company.hasOne(Person, { as: 'CEO' });

      await sequelize.sync({ force: true });
      await Company.create();

      const company = await Company.findOne({
        include: [{ model: Person, as: 'CEO' }],
        rejectOnEmpty: true,
      });

      expect(company).to.be.ok;
      expect(company.CEO).to.be.null;
    });

    it('should support a hasOne association reference', async () => {
      const Company = sequelize.define('Company', {});

      const Person = sequelize.define('Person', {});
      const CEO = Company.hasOne(Person, { as: 'CEO' });

      await sequelize.sync({ force: true });
      await Company.create();

      const user = await Company.findOne({
        include: [CEO],
      });

      expect(user).to.be.ok;
    });

    it('should support including a belongsTo association rather than a model/as pair', async () => {
      const Company = sequelize.define('Company', {});

      interface PersonModel extends Model<
        InferAttributes<PersonModel>,
        InferCreationAttributes<PersonModel>
      > {
        setEmployer: BelongsToSetAssociationMixin<Model, number>;
        employer?: NonAttribute<Model>;
      }

      const Person = sequelize.define<PersonModel>('Person', {});

      const Employer = Person.belongsTo(Company, { as: 'employer' });

      await sequelize.sync({ force: true });
      const [person0, company] = await Promise.all([Person.create(), Company.create()]);
      await person0.setEmployer(company);

      const person = await Person.findOne({
        include: [Employer],
        rejectOnEmpty: true,
      });

      expect(person).to.be.ok;
      expect(person.employer).to.be.ok;
    });

    it('should support a hasMany association reference', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        createTask: HasManyCreateAssociationMixin<Model>;
        tasks?: NonAttribute<Model[]>;
      }

      const User = sequelize.define<UserModel>('user', {});

      const Task = sequelize.define('task', {});
      const Tasks = User.hasMany(Task);

      Task.belongsTo(User);

      await sequelize.sync({ force: true });
      const user0 = await User.create();
      await user0.createTask();

      const user = await User.findOne({
        include: [Tasks],
        rejectOnEmpty: true,
      });

      expect(user).to.be.ok;
      expect(user.tasks).to.be.ok;
    });

    it('should support a hasMany association reference with a where condition', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        createTask: HasManyCreateAssociationMixin<Model>;
        tasks?: NonAttribute<Model[]>;
      }

      const User = sequelize.define<UserModel>('user', {});

      const Task = sequelize.define('task', { title: DataTypes.STRING });
      const Tasks = User.hasMany(Task);

      Task.belongsTo(User);

      await sequelize.sync({ force: true });
      const user0 = await User.create();

      await Promise.all([
        user0.createTask({
          title: 'trivial',
        }),
        user0.createTask({
          title: 'pursuit',
        }),
      ]);

      const user = await User.findOne({
        include: [{ association: Tasks, where: { title: 'trivial' } }],
        rejectOnEmpty: true,
      });

      expect(user).to.be.ok;
      expect(user.tasks).to.be.ok;
      expect(user.tasks!.length).to.equal(1);
    });

    it('should support a belongsToMany association reference', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        createGroup: BelongsToManyCreateAssociationMixin<Model>;
        groups?: NonAttribute<Model[]>;
      }

      const User = sequelize.define<UserModel>('user', {});

      const Group = sequelize.define('group', {});
      const Groups = User.belongsToMany(Group, { through: 'UserGroup' });

      Group.belongsToMany(User, { through: 'UserGroup' });

      await sequelize.sync({ force: true });
      const user0 = await User.create();
      await user0.createGroup();

      const user = await User.findOne({
        include: [Groups],
        rejectOnEmpty: true,
      });

      expect(user).to.be.ok;
      expect(user.groups).to.be.ok;
    });

    it('should support a simple nested belongsTo -> belongsTo include', async () => {
      interface TaskModel extends Model<
        InferAttributes<TaskModel>,
        InferCreationAttributes<TaskModel>
      > {
        id: CreationOptional<number>;

        setUser: BelongsToSetAssociationMixin<UserModel, number>;
        user?: NonAttribute<UserModel>;
      }

      const Task = sequelize.define<TaskModel, InferAttributes<TaskModel, { omit: 'id' }>>(
        'Task',
        {},
      );

      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        setGroup: BelongsToSetAssociationMixin<Model, number>;
        group?: NonAttribute<Model>;
      }

      const User = sequelize.define<UserModel>('User', {});

      const Group = sequelize.define('Group', {});

      Task.belongsTo(User);
      User.belongsTo(Group);

      await sequelize.sync({ force: true });

      const props0 = await promiseProps({
        task: Task.create(),
        user: User.create(),
        group: Group.create(),
      });

      await Promise.all([props0.task.setUser(props0.user), props0.user.setGroup(props0.group)]);
      const props = props0;

      const task = await Task.findOne({
        where: {
          id: props.task.id,
        },
        include: [
          {
            model: User,
            include: [{ model: Group }],
          },
        ],
        rejectOnEmpty: true,
      });

      expect(task.user).to.be.ok;
      expect(task.user!.group).to.be.ok;
    });

    it('should support a simple sibling set of belongsTo include', async () => {
      interface TaskModel extends Model {
        id: number;

        user?: Model;
        group?: Model;
      }

      const Task = sequelize.define<TaskModel>('Task', {});

      const User = sequelize.define('User', {});

      const Group = sequelize.define('Group', {});

      Task.belongsTo(User);
      Task.belongsTo(Group);

      await sequelize.sync({ force: true });

      const task0 = await Task.create(
        {
          user: {},
          group: {},
        },
        {
          include: [User, Group],
        },
      );

      const task = await Task.findOne({
        where: {
          id: task0.id,
        },
        include: [{ model: User }, { model: Group }],
        rejectOnEmpty: true,
      });

      expect(task.user).to.be.ok;
      expect(task.group).to.be.ok;
    });

    it('should support a simple nested hasOne -> hasOne include', async () => {
      const Task = sequelize.define('Task', {});

      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        group?: NonAttribute<GroupModel>;
        task?: NonAttribute<Model>;
      }

      const User = sequelize.define<UserModel>('User', {});

      interface GroupModel extends Model<
        InferAttributes<GroupModel>,
        InferCreationAttributes<GroupModel>
      > {
        id: CreationOptional<number>;

        user?: NonAttribute<UserModel>;
      }

      const Group = sequelize.define<GroupModel, InferAttributes<GroupModel, { omit: 'id' }>>(
        'Group',
        {},
      );

      User.hasOne(Task);
      Group.hasOne(User);
      User.belongsTo(Group);

      await sequelize.sync({ force: true });

      const user = await User.create(
        {
          task: {},
          group: {},
        },
        {
          include: [Task, Group],
        },
      );

      const group = await Group.findOne({
        where: {
          id: user.group!.id,
        },
        include: [
          {
            model: User,
            include: [{ model: Task }],
          },
        ],
        rejectOnEmpty: true,
      });

      expect(group.user).to.be.ok;
      expect(group.user!.task).to.be.ok;
    });

    it('should support a simple nested hasMany -> belongsTo include', async () => {
      interface TaskModel extends Model<
        InferAttributes<TaskModel>,
        InferCreationAttributes<TaskModel>
      > {
        project?: NonAttribute<Model>;
      }

      const Task = sequelize.define<TaskModel>('Task', {});

      interface UserModel extends Model {
        id: number;

        tasks?: TaskModel[];
      }

      const User = sequelize.define<UserModel>('User', {});

      const Project = sequelize.define('Project', {});

      User.hasMany(Task);
      Task.belongsTo(Project);

      await sequelize.sync({ force: true });
      await Project.bulkCreate([{ id: 1 }, { id: 2 }]);

      const user0 = await User.create(
        {
          tasks: [{ projectId: 1 }, { projectId: 2 }, { projectId: 1 }, { projectId: 2 }],
        },
        {
          include: [Task],
        },
      );

      const user = await User.findOne({
        where: {
          id: user0.id,
        },
        include: [
          {
            model: Task,
            include: [{ model: Project }],
          },
        ],
        rejectOnEmpty: true,
      });

      expect(user.tasks).to.be.ok;
      expect(user.tasks!.length).to.equal(4);

      for (const task of user.tasks!) {
        expect(task.project).to.be.ok;
      }
    });

    it('should support a simple nested belongsTo -> hasMany include', async () => {
      const Task = sequelize.define('Task', {});

      interface WorkerModel extends Model<
        InferAttributes<WorkerModel>,
        InferCreationAttributes<WorkerModel>
      > {
        id: CreationOptional<number>;

        project?: NonAttribute<ProjectModel>;
      }

      const Worker = sequelize.define<WorkerModel, InferAttributes<WorkerModel, { omit: 'id' }>>(
        'Worker',
        {},
      );

      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        workers?: NonAttribute<WorkerModel[]>;
        tasks?: NonAttribute<Model[]>;
      }

      const Project = sequelize.define<ProjectModel>('Project', {});

      Worker.belongsTo(Project);
      Project.hasMany(Worker);
      Project.hasMany(Task);

      await sequelize.sync({ force: true });

      const project = await Project.create(
        {
          workers: [{}],
          tasks: [{}, {}, {}, {}],
        },
        {
          include: [Worker, Task],
        },
      );

      const worker = await Worker.findOne({
        where: {
          id: project.workers![0].id,
        },
        include: [
          {
            model: Project,
            include: [{ model: Task }],
          },
        ],
        rejectOnEmpty: true,
      });

      expect(worker.project).to.be.ok;
      expect(worker.project!.tasks).to.be.ok;
      expect(worker.project!.tasks!.length).to.equal(4);
    });

    it('should support a simple nested hasMany to hasMany include', async () => {
      interface UserModel extends Model {
        id: number;
        products?: ProductModel[];
      }

      const User = sequelize.define<UserModel>('User', {});

      interface ProductModel extends Model<
        InferAttributes<ProductModel>,
        InferCreationAttributes<ProductModel>
      > {
        title: string | null;
        setTags: BelongsToManySetAssociationsMixin<Model, number>;
        tags?: NonAttribute<Model[]>;
      }

      const Product = sequelize.define<ProductModel>('Product', {
        title: DataTypes.STRING,
      });

      const Tag = sequelize.define('Tag', {
        name: DataTypes.STRING,
      });

      User.hasMany(Product);
      Product.belongsToMany(Tag, { through: 'product_tag' });
      Tag.belongsToMany(Product, { through: 'product_tag' });

      await sequelize.sync({ force: true });

      const [products, tags] = await Promise.all([
        User.create(
          {
            id: 1,
            products: [{ title: 'Chair' }, { title: 'Desk' }, { title: 'Dress' }, { title: 'Bed' }],
          },
          {
            include: [Product],
          },
        ).then(async () => {
          return Product.findAll({ order: [['id']] });
        }),
        Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]).then(async () => {
          return Tag.findAll({ order: [['id']] });
        }),
      ]);

      await Promise.all([
        products[0].setTags([tags[0], tags[2]]),
        products[1].setTags([tags[1]]),
        products[2].setTags([tags[0], tags[1], tags[2]]),
      ]);

      // @ts-expect-error -- TODO: attributes are missing in the types
      const order: Order = [User.getAttributes().id, [Product, 'id']];
      const user = await User.findOne({
        where: {
          id: 1,
        },
        include: [
          {
            model: Product,
            include: [{ model: Tag }],
          },
        ],
        order,
        rejectOnEmpty: true,
      });

      expect(user.products!.length).to.equal(4);
      expect(user.products![0].tags!.length).to.equal(2);
      expect(user.products![1].tags!.length).to.equal(1);
      expect(user.products![2].tags!.length).to.equal(3);
      expect(user.products![3].tags!.length).to.equal(0);
    });

    it('should support an include with multiple different association types', async () => {
      interface UserModel extends Model {
        id: number;
        setProducts: HasManySetAssociationsMixin<ProductModel, number>;
        Memberships?: GroupMemberModel[];
        products?: ProductModel[];
      }

      const User = sequelize.define<UserModel>('User', {});

      interface ProductModel extends Model {
        id: number;
        title: string | null;
        setTags: BelongsToManySetAssociationsMixin<Model, number>;
        setCategory: BelongsToSetAssociationMixin<Model, number>;
        tags?: Model[];
        Category?: Model;
        prices?: Model[];
      }

      const Product = sequelize.define<ProductModel>('Product', {
        title: DataTypes.STRING,
      });

      const Tag = sequelize.define('Tag', {
        name: DataTypes.STRING,
      });

      const Price = sequelize.define('Price', {
        value: DataTypes.FLOAT,
      });

      interface GroupModel extends Model {
        name: string | null;
      }

      const Group = sequelize.define<GroupModel>('Group', {
        name: DataTypes.STRING,
      });

      interface GroupMemberModel extends Model {
        id: number;
        group?: GroupModel;
        rank?: RankModel;
      }

      const GroupMember = sequelize.define<GroupMemberModel>('GroupMember', {});

      interface RankModel extends Model {
        canRemove: number | null;
      }

      const Rank = sequelize.define<RankModel>('Rank', {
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

      const [product1, product2, user0, tags] = await Promise.all([
        Product.create(
          {
            id: 1,
            title: 'Chair',
            prices: [{ value: 5 }, { value: 10 }],
          },
          { include: [Price] },
        ),
        Product.create(
          {
            id: 2,
            title: 'Desk',
            prices: [{ value: 5 }, { value: 10 }, { value: 15 }, { value: 20 }],
          },
          { include: [Price] },
        ),
        User.create(
          {
            id: 1,
            Memberships: [
              {
                id: 1,
                group: { name: 'Developers' },
                rank: { name: 'Admin', canInvite: 1, canRemove: 1 },
              },
              {
                id: 2,
                group: { name: 'Designers' },
                rank: { name: 'Member', canInvite: 1, canRemove: 0 },
              },
            ],
          },
          {
            include: { model: GroupMember, as: 'Memberships', include: [Group, Rank] },
          },
        ),
        Tag.bulkCreate([{ name: 'A' }, { name: 'B' }, { name: 'C' }]).then(async () => {
          return Tag.findAll();
        }),
      ]);

      await Promise.all([
        user0.setProducts([product1, product2]),
        product1.setTags([tags[0], tags[2]]),
        product2.setTags([tags[1]]),
        product1.setCategory(tags[1]),
      ]);

      const user = await User.findOne({
        where: { id: 1 },
        include: [
          {
            model: GroupMember,
            as: 'Memberships',
            include: [Group, Rank],
          },
          {
            model: Product,
            include: [{ model: Tag, as: 'tags' }, { model: Tag, as: 'Category' }, Price],
          },
        ],
        rejectOnEmpty: true,
      });

      user.Memberships!.sort(sortById);
      expect(user.Memberships!.length).to.equal(2);
      expect(user.Memberships![0].group!.name).to.equal('Developers');
      expect(user.Memberships![0].rank!.canRemove).to.equal(1);
      expect(user.Memberships![1].group!.name).to.equal('Designers');
      expect(user.Memberships![1].rank!.canRemove).to.equal(0);

      user.products!.sort(sortById);
      expect(user.products!.length).to.equal(2);
      expect(user.products![0].tags!.length).to.equal(2);
      expect(user.products![1].tags!.length).to.equal(1);
      expect(user.products![0].Category).to.be.ok;
      expect(user.products![1].Category).not.to.be.ok;

      expect(user.products![0].prices!.length).to.equal(2);
      expect(user.products![1].prices!.length).to.equal(4);
    });

    it('should support specifying attributes', async () => {
      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        title: string | null;
      }

      const Project = sequelize.define<ProjectModel>('Project', {
        title: DataTypes.STRING,
      });

      interface TaskModel extends Model {
        title: string | null;
        description: string | null;
        project?: ProjectModel;
      }

      const Task = sequelize.define<TaskModel>('Task', {
        title: DataTypes.STRING,
        description: DataTypes.TEXT,
      });

      Project.hasMany(Task);
      Task.belongsTo(Project);

      await sequelize.sync({ force: true });

      await Task.create(
        {
          title: 'FooBar',
          project: { title: 'BarFoo' },
        },
        {
          include: [Project],
        },
      );

      const tasks = await Task.findAll({
        attributes: ['title'],
        include: [{ model: Project, attributes: ['title'] }],
      });

      expect(tasks[0].title).to.equal('FooBar');
      expect(tasks[0].project!.title).to.equal('BarFoo');

      expect(omit(tasks[0].get(), 'project')).to.deep.equal({ title: 'FooBar' });
      expect(tasks[0].project!.get()).to.deep.equal({ title: 'BarFoo' });
    });

    it('should support Sequelize.literal and renaming of attributes in included model attributes', async () => {
      interface PostModel extends Model<
        InferAttributes<PostModel>,
        InferCreationAttributes<PostModel>
      > {
        createPostComment: HasManyCreateAssociationMixin<Model>;
        postComments?: NonAttribute<Model[]>;
      }

      const Post = sequelize.define<PostModel>('Post', {});

      const PostComment = sequelize.define('PostComment', {
        someProperty: DataTypes.VIRTUAL, // Since we specify the AS part as a part of the literal string, not with sequelize syntax, we have to tell sequelize about the field
        comment_title: DataTypes.STRING,
      });

      Post.hasMany(PostComment);

      await sequelize.sync({ force: true });
      const post = await Post.create({});

      await post.createPostComment({
        comment_title: 'WAT',
      });

      const existsByDialect: Record<string, string> = {
        db2: 'EXISTS(SELECT 1 FROM SYSIBM.SYSDUMMY1)',
        ibmi: '1',
        mssql: 'CAST(CASE WHEN EXISTS(SELECT 1) THEN 1 ELSE 0 END AS BIT)',
        oracle: '(CASE WHEN EXISTS(SELECT 1 FROM DUAL) THEN 1 ELSE 0 END)',
      };
      const exists = existsByDialect[dialect] ?? 'EXISTS(SELECT 1)';

      const posts = await Post.findAll({
        include: [
          {
            model: PostComment,
            attributes: [
              Sequelize.literal(`${exists} AS "postComments.someProperty"`),
              [Sequelize.literal(exists), 'someProperty2'],
              ['comment_title', 'commentTitle'],
            ],
          },
        ],
      });

      expect(posts[0].postComments![0].get('someProperty')).to.be.ok;
      expect(posts[0].postComments![0].get('someProperty2')).to.be.ok;
      expect(posts[0].postComments![0].get('commentTitle')).to.equal('WAT');
    });

    it('should support self associated hasMany (with through) include', async () => {
      interface GroupModel extends Model<
        InferAttributes<GroupModel>,
        InferCreationAttributes<GroupModel>
      > {
        id: CreationOptional<number>;
        name: string | null;
        setOutsourcingCompanies: BelongsToManySetAssociationsMixin<GroupModel, number>;
        OutsourcingCompanies?: NonAttribute<GroupModel[]>;
      }

      const Group = sequelize.define<GroupModel, InferAttributes<GroupModel, { omit: 'id' }>>(
        'Group',
        {
          name: DataTypes.STRING,
        },
      );

      Group.belongsToMany(Group, {
        through: 'groups_outsourcing_companies',
        as: 'OutsourcingCompanies',
        inverse: { as: 'OutsourcedCompanies' },
      });

      await sequelize.sync({ force: true });

      await Group.bulkCreate([
        { name: 'SoccerMoms' },
        { name: 'Coca Cola' },
        { name: 'Dell' },
        { name: 'Pepsi' },
      ]);

      const groups = await Group.findAll();
      await groups[0].setOutsourcingCompanies(groups.slice(1));

      const group = await Group.findOne({
        where: {
          id: groups[0].id,
        },
        include: [{ model: Group, as: 'OutsourcingCompanies' }],
        rejectOnEmpty: true,
      });

      expect(group.OutsourcingCompanies).to.have.length(3);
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

      await sequelize.sync({ force: true });

      const [user0, group] = await Promise.all([
        User.create({ dateField: new Date(Date.UTC(2014, 1, 20)) }),
        Group.create({ dateField: new Date(Date.UTC(2014, 1, 20)) }),
      ]);

      await user0.addGroup(group);

      const user = await User.findOne({
        where: {
          id: user0.id,
        },
        include: [Group],
        rejectOnEmpty: true,
      });

      expect(user.dateField!.getTime()).to.equal(Date.UTC(2014, 1, 20));
      expect(user.groups![0].dateField!.getTime()).to.equal(Date.UTC(2014, 1, 20));
    });

    it('should support include when retrieving associated objects', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        name: string | null;
        addGroup: BelongsToManyAddAssociationMixin<GroupModel, number>;
        getGroups: BelongsToManyGetAssociationsMixin<GroupModel>;
      }

      const User = sequelize.define<UserModel>('user', {
        name: DataTypes.STRING,
      });

      interface GroupModel extends Model<
        InferAttributes<GroupModel>,
        InferCreationAttributes<GroupModel>
      > {
        name: string | null;
        addMember: BelongsToManyAddAssociationMixin<UserModel, number>;
        Members?: NonAttribute<UserModel[]>;
      }

      const Group = sequelize.define<GroupModel>('group', {
        name: DataTypes.STRING,
      });

      const UserGroup = sequelize.define('user_group', {
        vip: DataTypes.INTEGER,
      });

      User.hasMany(Group);
      Group.belongsTo(User);
      User.belongsToMany(Group, {
        through: UserGroup,
        as: 'Clubs',
        inverse: {
          as: 'Members',
        },
      });

      await sequelize.sync({ force: true });

      const [owner, member, group] = await Promise.all([
        User.create({ name: 'Owner' }),
        User.create({ name: 'Member' }),
        Group.create({ name: 'Group' }),
      ]);

      await owner.addGroup(group);
      await group.addMember(member);

      const groups = await owner.getGroups({
        include: [
          {
            model: User,
            as: 'Members',
          },
        ],
      });

      expect(groups.length).to.equal(1);
      expect(groups[0].Members![0].name).to.equal('Member');
    });
  });

  async function createUsersAndItems() {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      setItem: HasOneSetAssociationMixin<ItemModel, number>;
      item?: NonAttribute<ItemModel>;
    }

    const User = sequelize.define<UserModel>('User', {});

    interface ItemModel extends Model<
      InferAttributes<ItemModel>,
      InferCreationAttributes<ItemModel>
    > {
      test: string | null;
    }

    const Item = sequelize.define<ItemModel>('Item', { test: DataTypes.STRING });

    User.hasOne(Item);
    Item.belongsTo(User);

    await sequelize.sync({ force: true });

    const [users, items] = await Promise.all([
      User.bulkCreate([{}, {}, {}]).then(async () => {
        return User.findAll();
      }),
      Item.bulkCreate([{ test: 'abc' }, { test: 'def' }, { test: 'ghi' }]).then(async () => {
        return Item.findAll();
      }),
    ]);

    await Promise.all([
      users[0].setItem(items[0]),
      users[1].setItem(items[1]),
      users[2].setItem(items[2]),
    ]);

    return { User, Item };
  }

  describe('where', () => {
    it('should support and()', async () => {
      const { Item, User } = await createUsersAndItems();

      const result = await User.findAll({
        include: [{ model: Item, where: and({ test: 'def' }) }],
      });

      expect(result.length).to.eql(1);
      expect(result[0].item!.test).to.eql('def');
    });

    it('should support or()', async () => {
      const { Item, User } = await createUsersAndItems();

      await expect(
        User.findAll({
          include: [
            {
              model: Item,
              where: or(
                {
                  test: 'def',
                },
                {
                  test: 'abc',
                },
              ),
            },
          ],
        }),
      ).to.eventually.have.length(2);
    });
  });

  describe('findAndCountAll', () => {
    it('should include associations to findAndCountAll', async () => {
      const { Item, User } = await createUsersAndItems();

      const result = await User.findAndCountAll({
        include: [
          {
            model: Item,
            where: {
              test: 'def',
            },
          },
        ],
      });

      expect(result.count).to.eql(1);

      expect(result.rows.length).to.eql(1);
      expect(result.rows[0].item!.test).to.eql('def');
    });
  });

  describe('association getter', () => {
    it('should support getting an include on a N:M association getter', async () => {
      const Question = sequelize.define('Question', {});

      const Answer = sequelize.define('Answer', {});

      interface QuestionnaireModel extends Model<
        InferAttributes<QuestionnaireModel>,
        InferCreationAttributes<QuestionnaireModel>
      > {
        getQuestions: HasManyGetAssociationsMixin<Model>;
      }

      const Questionnaire = sequelize.define<QuestionnaireModel>('Questionnaire', {});

      Question.belongsToMany(Answer, { through: 'question_answer' });
      Answer.belongsToMany(Question, { through: 'question_answer' });

      Questionnaire.hasMany(Question);
      Question.belongsTo(Questionnaire);

      await sequelize.sync({ force: true });
      const questionnaire = await Questionnaire.create();

      await questionnaire.getQuestions({
        include: Answer,
      });
    });
  });

  describe('right join', () => {
    it('should support getting an include with a right join', async () => {
      const User = sequelize.define('user', {
        name: DataTypes.STRING,
      });

      const Group = sequelize.define('group', {
        name: DataTypes.STRING,
      });

      User.hasMany(Group);
      Group.belongsTo(User);

      await sequelize.sync({ force: true });

      await Promise.all([
        User.create({ name: 'User 1' }),
        User.create({ name: 'User 2' }),
        User.create({ name: 'User 3' }),
        Group.create({ name: 'A Group' }),
      ]);

      const groups = await Group.findAll({
        include: [
          {
            model: User,
            right: true,
          },
        ],
      });

      if (sequelize.dialect.supports['RIGHT JOIN']) {
        expect(groups.length).to.equal(3);
      } else {
        expect(groups.length).to.equal(1);
      }
    });

    it('should support getting an include through with a right join', async () => {
      const User = sequelize.define('user', {
        name: DataTypes.STRING,
      });

      interface GroupModel extends Model<
        InferAttributes<GroupModel>,
        InferCreationAttributes<GroupModel>
      > {
        name: string | null;
        addMember: BelongsToManyAddAssociationMixin<Model, number>;
      }

      const Group = sequelize.define<GroupModel>('group', {
        name: DataTypes.STRING,
      });

      const UserGroup = sequelize.define('user_group', {
        vip: DataTypes.INTEGER,
      });

      User.hasMany(Group);
      Group.belongsTo(User);
      User.belongsToMany(Group, {
        through: UserGroup,
        as: 'Clubs',
        foreignKeyConstraints: false,
        inverse: {
          as: 'Members',
          foreignKeyConstraints: false,
        },
      });

      await sequelize.sync({ force: true });

      const [member1, member2, group1, group2] = await Promise.all([
        User.create({ name: 'Member 1' }),
        User.create({ name: 'Member 2' }),
        Group.create({ name: 'Group 1' }),
        Group.create({ name: 'Group 2' }),
      ]);

      await Promise.all([
        group1.addMember(member1),
        group1.addMember(member2),
        group2.addMember(member1),
      ]);

      await group2.destroy();

      const groups = await Group.findAll({
        include: [
          {
            model: User,
            as: 'Members',
            right: true,
          },
        ],
      });

      if (sequelize.dialect.supports['RIGHT JOIN']) {
        expect(groups.length).to.equal(2);
      } else {
        expect(groups.length).to.equal(1);
      }
    });
  });

  describe('nested includes', () => {
    interface EmployeeModel extends Model<
      InferAttributes<EmployeeModel>,
      InferCreationAttributes<EmployeeModel>
    > {
      name: string | null;
      setClearence: HasOneSetAssociationMixin<Model, number>;
    }

    let Employee: ModelStatic<EmployeeModel>;

    interface TeamModel extends Model<
      InferAttributes<TeamModel>,
      InferCreationAttributes<TeamModel>
    > {
      name: string | null;
      addMembers: HasManyAddAssociationsMixin<EmployeeModel, number>;
      members?: NonAttribute<EmployeeModel[]>;
    }

    let Team: ModelStatic<TeamModel>;
    let Clearence: ModelStatic;

    beforeEach(async () => {
      Employee = sequelize.define<EmployeeModel>('Employee', { name: DataTypes.STRING });
      Team = sequelize.define<TeamModel>('Team', { name: DataTypes.STRING });
      Clearence = sequelize.define('Clearence', { level: DataTypes.INTEGER });

      Team.hasMany(Employee, { as: 'members' });
      Employee.hasOne(Clearence, {
        as: 'clearence',
        foreignKey: 'employeeId',
      });
      Clearence.belongsTo(Employee, {
        as: 'employee',
        foreignKey: 'employeeId',
      });

      await sequelize.sync({ force: true });

      const instances = await Promise.all([
        Team.create({ name: 'TeamA' }),
        Team.create({ name: 'TeamB' }),
        Employee.create({ name: 'John' }),
        Employee.create({ name: 'Jane' }),
        Employee.create({ name: 'Josh' }),
        Employee.create({ name: 'Jill' }),
        Clearence.create({ level: 3 }),
        Clearence.create({ level: 5 }),
      ]);

      await Promise.all([
        instances[0].addMembers([instances[2], instances[3]]),
        instances[1].addMembers([instances[4], instances[5]]),
        instances[2].setClearence(instances[6]),
        instances[3].setClearence(instances[7]),
      ]);
    });

    it('should not ripple grandchild required to top level find when required of child is set to false', async () => {
      const teams = await Team.findAll({
        include: [
          {
            association: Team.associations.members,
            required: false,
            include: [
              {
                association: Employee.associations.clearence,
                required: true,
              },
            ],
          },
        ],
      });

      expect(teams).to.have.length(2);
    });

    it('should support eager loading associations using the name of the relation (string)', async () => {
      const team = await Team.findOne({
        where: {
          name: 'TeamA',
        },
        include: [
          {
            association: 'members',
            required: true,
          },
        ],
        rejectOnEmpty: true,
      });

      expect(team.members).to.have.length(2);
    });

    it('should not ripple grandchild required to top level find when required of child is not given (implicitly false)', async () => {
      const teams = await Team.findAll({
        include: [
          {
            association: Team.associations.members,
            include: [
              {
                association: Employee.associations.clearence,
                required: true,
              },
            ],
          },
        ],
      });

      expect(teams).to.have.length(2);
    });

    it('should ripple grandchild required to top level find when required of child is set to true as well', async () => {
      const teams = await Team.findAll({
        include: [
          {
            association: Team.associations.members,
            required: true,
            include: [
              {
                association: Employee.associations.clearence,
                required: true,
              },
            ],
          },
        ],
      });

      expect(teams).to.have.length(1);
    });
  });
});
