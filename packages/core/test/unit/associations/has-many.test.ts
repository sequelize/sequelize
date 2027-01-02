import type { ForeignKey, HasManySetAssociationsMixin, InferAttributes } from '@sequelize/core';
import { DataTypes, Model, Op } from '@sequelize/core';
import { expect } from 'chai';
import each from 'lodash/each.js';
import type { SinonStub } from 'sinon';
import sinon from 'sinon';
import { beforeAll2, getTestDialectTeaser, sequelize } from '../../support.js';

describe(getTestDialectTeaser('hasMany'), () => {
  it('throws when invalid model is passed', () => {
    const User = sequelize.define('User');

    expect(() => {
      // @ts-expect-error -- testing that invalid input results in error
      User.hasMany();
    }).to.throw(
      `User.hasMany was called with undefined as the target model, but it is not a subclass of Sequelize's Model class`,
    );
  });

  it('forbids alias inference in self-associations', () => {
    const User = sequelize.define('User');

    expect(() => {
      User.hasMany(User);
    }).to.throwWithCause(
      'Both options "as" and "inverse.as" must be defined for hasMany self-associations, and their value must be different',
    );
  });

  it('allows self-associations with explicit alias', () => {
    const Category = sequelize.define('Category');

    Category.hasMany(Category, { as: 'childCategories', inverse: { as: 'parentCategory' } });
  });

  it('capitalizes the first letter of the association name in the accessors', () => {
    const User = sequelize.define('User');
    const Task = sequelize.define('Task');

    const { accessors } = User.hasMany(Task, { as: { plural: 'éclairs', singular: 'éclair' } });

    expect(accessors.get).to.equal('getÉclairs');
    expect(accessors.add).to.equal('addÉclair');
  });

  it('supports an association name without singular form', () => {
    const User = sequelize.define('User');
    const Task = sequelize.define('Task');

    // @ts-expect-error -- "singular" is required by the typings
    const { accessors } = User.hasMany(Task, { as: { plural: 'tasks' } });

    expect(accessors.get).to.equal('getTasks');
    expect(accessors.add).to.equal('add');
  });

  it('allows customizing the inverse association name (long form)', () => {
    const User = sequelize.define('User');
    const Task = sequelize.define('Task');

    User.hasMany(Task, { as: 'tasks', inverse: { as: 'user' } });

    expect(Task.associations.user).to.be.ok;
    expect(User.associations.tasks).to.be.ok;
  });

  it('allows customizing the inverse association name (shorthand)', () => {
    const User = sequelize.define('User');
    const Task = sequelize.define('Task');

    User.hasMany(Task, { as: 'tasks', inverse: 'user' });

    expect(Task.associations.user).to.be.ok;
    expect(User.associations.tasks).to.be.ok;
  });

  it('generates a default association name', () => {
    const User = sequelize.define('User', {});
    const Task = sequelize.define('Task', {});

    User.hasMany(Task);

    expect(Object.keys(Task.associations)).to.deep.eq(['user']);
    expect(Object.keys(User.associations)).to.deep.eq(['tasks']);
  });

  it('supports a primary key name that ends with an underscore', () => {
    const User = sequelize.define('User', {
      id_: { type: DataTypes.INTEGER, primaryKey: true },
    });
    const UserStuff = sequelize.define('UserStuff');

    expect(() => User.hasMany(UserStuff)).to.not.throw();
    expect(UserStuff.getAttributes()).to.have.property('userId');
  });

  describe('optimizations using bulk create, destroy and update', () => {
    const vars = beforeAll2(() => {
      class User extends Model<InferAttributes<User>> {
        declare id: number;
        declare setTasks: HasManySetAssociationsMixin<Task, number>;
      }

      class Task extends Model<InferAttributes<Task>> {}

      User.init({ username: DataTypes.STRING }, { sequelize });
      Task.init({ title: DataTypes.STRING }, { sequelize });
      User.hasMany(Task);

      const user = User.build({
        id: 42,
      });
      const task1 = Task.build({
        id: 15,
      });
      const task2 = Task.build({
        id: 16,
      });

      return { User, Task, user, task1, task2 };
    });

    let findAll: SinonStub;
    let update: SinonStub;

    beforeEach(() => {
      const { Task } = vars;

      findAll = sinon.stub(Task, 'findAll').resolves([]);
      update = sinon.stub(Task, 'update').resolves([0]);
    });

    afterEach(() => {
      findAll.restore();
      update.restore();
    });

    it('uses one update statement for addition', async () => {
      const { user, task1, task2 } = vars;

      await user.setTasks([task1, task2]);
      expect(findAll).to.have.been.calledOnce;
      expect(update).to.have.been.calledOnce;
    });

    it('uses one delete from statement', async () => {
      const { user, task1, task2 } = vars;

      findAll
        .onFirstCall()
        .resolves([])
        .onSecondCall()
        .resolves([
          { userId: 42, taskId: 15 },
          { userId: 42, taskId: 16 },
        ]);

      await user.setTasks([task1, task2]);
      update.resetHistory();
      await user.setTasks([]);
      expect(findAll).to.have.been.calledTwice;
      expect(update).to.have.been.calledOnce;
    });
  });

  describe('mixin', () => {
    const vars = beforeAll2(() => {
      const User = sequelize.define('User');
      const Task = sequelize.define('Task');

      return { User, Task };
    });

    it('should mixin association methods', () => {
      const { User, Task } = vars;

      const as = Math.random().toString();
      const association = User.hasMany(Task, { as });

      // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore -- This only became invalid starting with TS 5.4
      expect(User.prototype[association.accessors.get]).to.be.a('function');
      // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore -- This only became invalid starting with TS 5.4
      expect(User.prototype[association.accessors.set]).to.be.a('function');
      // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore -- This only became invalid starting with TS 5.4
      expect(User.prototype[association.accessors.addMultiple]).to.be.a('function');
      // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore -- This only became invalid starting with TS 5.4
      expect(User.prototype[association.accessors.add]).to.be.a('function');
      // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore -- This only became invalid starting with TS 5.4
      expect(User.prototype[association.accessors.remove]).to.be.a('function');
      // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore -- This only became invalid starting with TS 5.4
      expect(User.prototype[association.accessors.removeMultiple]).to.be.a('function');
      // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore -- This only became invalid starting with TS 5.4
      expect(User.prototype[association.accessors.hasSingle]).to.be.a('function');
      // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore -- This only became invalid starting with TS 5.4
      expect(User.prototype[association.accessors.hasAll]).to.be.a('function');
      // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore -- This only became invalid starting with TS 5.4
      expect(User.prototype[association.accessors.count]).to.be.a('function');
    });

    it('should not override custom methods', () => {
      const { User, Task } = vars;

      const methods = {
        getTasks: 'get',
        countTasks: 'count',
        hasTask: 'has',
        hasTasks: 'has',
        setTasks: 'set',
        addTask: 'add',
        addTasks: 'add',
        removeTask: 'remove',
        removeTasks: 'remove',
        createTask: 'create',
      };

      function originalMethod() {}

      each(methods, (alias, method) => {
        // TODO: remove this eslint-disable once we drop support for TypeScript <= 5.3
        // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
        // @ts-ignore -- This only became invalid starting with TS 5.4
        User.prototype[method] = originalMethod;
      });

      User.hasMany(Task, { as: 'tasks' });

      const user = User.build();

      each(methods, (alias, method) => {
        // @ts-expect-error -- dynamic type, not worth typing
        expect(user[method]).to.eq(originalMethod);
      });
    });

    it('should not override attributes', () => {
      const { Task } = vars;

      class Project extends Model<InferAttributes<Project>> {
        declare hasTasks: boolean | null;
      }

      Project.init(
        {
          hasTasks: DataTypes.BOOLEAN,
        },
        { sequelize },
      );

      Project.hasMany(Task);

      const project = Project.build();

      expect(project.hasTasks).not.to.be.a('function');
    });
  });

  describe('get', () => {
    function getModels() {
      class User extends Model<InferAttributes<User>> {}

      class Task extends Model<InferAttributes<Task>> {
        declare user_id: ForeignKey<string | null>;
      }

      User.init(
        {
          id: {
            type: DataTypes.STRING,
            primaryKey: true,
          },
        },
        { sequelize },
      );
      Task.init({}, { sequelize });

      return { Task, User };
    }

    const idA = Math.random().toString();
    const idB = Math.random().toString();
    const idC = Math.random().toString();
    const foreignKey = 'user_id';

    it('should fetch associations for a single instance', async () => {
      const { Task, User } = getModels();

      const findAll = sinon.stub(Task, 'findAll').resolves([Task.build({}), Task.build({})]);

      const UserTasks = User.hasMany(Task, { foreignKey });
      const actual = UserTasks.get(User.build({ id: idA }));

      const where = {
        [foreignKey]: idA,
      };

      expect(findAll).to.have.been.calledOnce;
      expect(findAll.firstCall.args[0]?.where).to.deep.equal(where);

      try {
        const results = await actual;
        expect(results).to.be.an('array');
        expect(results.length).to.equal(2);
      } finally {
        findAll.restore();
      }
    });

    it('should fetch associations for multiple source instances', async () => {
      const { Task, User } = getModels();

      const UserTasks = User.hasMany(Task, { foreignKey });

      const findAll = sinon.stub(Task, 'findAll').returns(
        Promise.resolve([
          Task.build({
            user_id: idA,
          }),
          Task.build({
            user_id: idA,
          }),
          Task.build({
            user_id: idA,
          }),
          Task.build({
            user_id: idB,
          }),
        ]),
      );

      const actual = UserTasks.get([
        User.build({ id: idA }),
        User.build({ id: idB }),
        User.build({ id: idC }),
      ]);

      expect(findAll).to.have.been.calledOnce;
      expect(findAll.firstCall.args[0]?.where).to.have.property(foreignKey);
      // @ts-expect-error -- not worth typing for this test
      expect(findAll.firstCall.args[0]?.where[foreignKey]).to.have.property(Op.in);
      // @ts-expect-error -- not worth typing for this test
      expect(findAll.firstCall.args[0]?.where[foreignKey][Op.in]).to.deep.equal([idA, idB, idC]);

      try {
        const result = await actual;
        expect(result).to.be.instanceOf(Map);
        expect([...result.keys()]).to.deep.equal([idA, idB, idC]);

        expect(result.get(idA)?.length).to.equal(3);
        expect(result.get(idB)?.length).to.equal(1);
        expect(result.get(idC)?.length).to.equal(0);
      } finally {
        findAll.restore();
      }
    });

    it('should query a source key shared by several instances only once', async () => {
      const { Task, User } = getModels();

      const UserTasks = User.hasMany(Task, { foreignKey });
      const users = [User.build({ id: idA }), User.build({ id: idA }), User.build({ id: idB })];

      const findAll = sinon.stub(Task, 'findAll').resolves([]);

      try {
        await UserTasks.get(users);
        await UserTasks.get(users, { limit: 2 });

        expect(findAll.firstCall.args[0]?.where).to.deep.equal({
          [foreignKey]: { [Op.in]: [idA, idB] },
        });
        expect(findAll.secondCall.args[0]?.groupedLimit).to.deep.equal({
          limit: 2,
          on: UserTasks,
          values: [idA, idB],
        });
      } finally {
        findAll.restore();
      }
    });
  });

  describe('association hooks', () => {
    function getModels() {
      class Project extends Model<InferAttributes<Project>> {
        declare title: string | null;
      }

      class Task extends Model<InferAttributes<Task>> {
        declare user_id: ForeignKey<string | null>;
        declare title: string | null;
      }

      Project.init({ title: DataTypes.STRING }, { sequelize });
      Task.init({ title: DataTypes.STRING }, { sequelize });

      return { Task, Project };
    }

    describe('beforeHasManyAssociate', () => {
      it('should trigger', () => {
        const { Task, Project } = getModels();

        const beforeAssociate = sinon.spy();
        Project.beforeAssociate(beforeAssociate);
        Project.hasMany(Task, { hooks: true });

        const beforeAssociateArgs = beforeAssociate.getCall(0).args;

        expect(beforeAssociate).to.have.been.called;
        expect(beforeAssociateArgs.length).to.equal(2);

        const firstArg = beforeAssociateArgs[0];
        expect(Object.keys(firstArg).join(',')).to.equal('source,target,type,sequelize');
        expect(firstArg.source).to.equal(Project);
        expect(firstArg.target).to.equal(Task);
        expect(firstArg.type.name).to.equal('HasMany');
        expect(firstArg.sequelize.constructor.name).to.equal('Sequelize');
      });

      it('should not trigger association hooks', () => {
        const { Task, Project } = getModels();

        const beforeAssociate = sinon.spy();
        Project.beforeAssociate(beforeAssociate);
        Project.hasMany(Task, { hooks: false });
        expect(beforeAssociate).to.not.have.been.called;
      });
    });

    describe('afterHasManyAssociate', () => {
      it('should trigger', () => {
        const { Task, Project } = getModels();

        const afterAssociate = sinon.spy();
        Project.afterAssociate(afterAssociate);
        Project.hasMany(Task, { hooks: true });

        const afterAssociateArgs = afterAssociate.getCall(0).args;

        expect(afterAssociate).to.have.been.called;

        const firstArg = afterAssociateArgs[0];

        expect(Object.keys(firstArg).join(',')).to.equal(
          'source,target,type,association,sequelize',
        );
        expect(firstArg.source).to.equal(Project);
        expect(firstArg.target).to.equal(Task);
        expect(firstArg.type.name).to.equal('HasMany');
        expect(firstArg.association.constructor.name).to.equal('HasMany');
        expect(firstArg.sequelize.constructor.name).to.equal('Sequelize');
      });
      it('should not trigger association hooks', () => {
        const { Task, Project } = getModels();

        const afterAssociate = sinon.spy();
        Project.afterAssociate(afterAssociate);
        Project.hasMany(Task, { hooks: false });
        expect(afterAssociate).to.not.have.been.called;
      });
    });
  });

  describe('raw plain objects', () => {
    const rawVars = beforeAll2(() => {
      class User extends Model<InferAttributes<User>> {
        declare id: number;
        declare setTasks: HasManySetAssociationsMixin<Task, number>;
        declare addTask: any;
        declare addTasks: any;
      }

      class Task extends Model<InferAttributes<Task>> {
        declare id: number;
        declare title: string;
        declare userId: ForeignKey<number> | null;
      }

      User.init({ username: DataTypes.STRING }, { sequelize });
      Task.init({ title: DataTypes.STRING }, { sequelize });
      // The inverse is named `user`, so the foreign key on Task is `userId`.
      User.hasMany(Task, { as: 'tasks', inverse: { as: 'user' } });

      const user = User.build({ id: 1 });

      return { User, Task, user };
    });

    // The model class is only available once `beforeAll2` has run, so its instance type
    // cannot be named directly.
    type TaskInstance = InstanceType<(typeof rawVars)['Task']>;

    let save: SinonStub;
    let update: SinonStub;
    let destroy: SinonStub;
    let findAll: SinonStub;

    // The foreign key each saved record was given, in order.
    let savedForeignKeys: unknown[];

    beforeEach(() => {
      const { Task } = rawVars;

      savedForeignKeys = [];
      findAll = sinon.stub(Task, 'findAll').resolves([]);
      save = sinon.stub(Task.prototype, 'save').callsFake(async function (this: TaskInstance) {
        savedForeignKeys.push(this.get('userId'));

        return this;
      });
      update = sinon.stub(Task, 'update').resolves([1]);
      destroy = sinon.stub(Task, 'destroy').resolves(1);
    });

    afterEach(() => {
      findAll.restore();
      save.restore();
      update.restore();
      destroy.restore();
    });

    it('add() accepts a raw plain object and creates the record', async () => {
      const { user } = rawVars;

      await user.addTask({ title: 'raw task' });

      expect(save).to.have.been.calledOnce;
      // the new record must be linked to the source instance
      expect(savedForeignKeys).to.deep.equal([1]);
      expect(update).to.not.have.been.called;
    });

    it('add() accepts an array of raw plain objects and creates each', async () => {
      const { user } = rawVars;

      await user.addTasks([{ title: 'task a' }, { title: 'task b' }]);

      expect(save).to.have.been.calledTwice;
      expect(savedForeignKeys).to.deep.equal([1, 1]);
      expect(update).to.not.have.been.called;
    });

    it('set() accepts a raw plain object and creates the record', async () => {
      const { user } = rawVars;

      await user.setTasks([{ title: 'new task' }]);

      expect(save).to.have.been.calledOnce;
      // the new record must be linked to the source instance
      expect(savedForeignKeys).to.deep.equal([1]);
    });

    it('set() still works with primary key values (existing behavior)', async () => {
      const { user } = rawVars;

      await user.setTasks([10]);

      // Should update, not create
      expect(save).to.not.have.been.called;
      expect(update).to.have.been.called;
    });

    it('set() treats a plain object that carries the primary key as a key', async () => {
      const { user } = rawVars;

      await user.setTasks([{ id: 10 }]);

      // Should update, not create
      expect(save).to.not.have.been.called;
      expect(update).to.have.been.called;
    });

    it('set() links an instance the caller built but did not save, like upstream does', async () => {
      const { Task, user } = rawVars;

      // An unsaved instance is still an instance: upstream links it by its primary key rather
      // than creating a record for it.
      const task = Task.build({ id: 10, title: 'unsaved' });

      await user.setTasks([task]);

      expect(save).to.not.have.been.called;
      expect(update).to.have.been.called;
    });
  });
});
