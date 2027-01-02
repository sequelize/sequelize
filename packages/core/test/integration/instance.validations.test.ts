import type {
  BelongsToSetAssociationMixin,
  CreationOptional,
  HasOneSetAssociationMixin,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes, ValidationError } from '@sequelize/core';
import { expect } from 'chai';
import { getTestDialect, rand, sequelize } from './support.js';

interface TestModel extends Model<InferAttributes<TestModel>, InferCreationAttributes<TestModel>> {
  id: CreationOptional<number>;
  uniqueName: string | null;
}

describe('InstanceValidator', () => {
  describe('#update', () => {
    it('should allow us to update specific columns without tripping the validations', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        id: CreationOptional<number>;
        username: string | null;
        email: string;
      }

      const User = sequelize.define<UserModel, InferAttributes<UserModel, { omit: 'id' }>>(
        'model',
        {
          username: DataTypes.STRING,
          email: {
            type: DataTypes.STRING,
            allowNull: false,
            validate: {
              isEmail: {
                msg: 'You must enter a valid email address',
              },
            },
          },
        },
      );

      await User.sync({ force: true });
      const user = await User.create({ username: 'bob', email: 'hello@world.com' });

      await User.update({ username: 'toni' }, { where: { id: user.id } });

      const user0 = await User.findByPk(1, { rejectOnEmpty: true });
      expect(user0.username).to.equal('toni');
    });

    it('should be able to emit an error upon updating when a validation has failed from an instance', async () => {
      const Model = sequelize.define('model', {
        name: {
          type: DataTypes.STRING,
          allowNull: false,
          validate: {
            notEmpty: true, // don't allow empty strings
          },
        },
      });

      await Model.sync({ force: true });
      const model = await Model.create({ name: 'World' });

      const error = await expect(model.update({ name: '' })).to.be.rejectedWith(ValidationError);
      expect(error.get('name')[0].message).to.equal('Validation notEmpty on name failed');
    });

    it('should be able to emit an error upon updating when a validation has failed from the factory', async () => {
      const Model = sequelize.define('model', {
        name: {
          type: DataTypes.STRING,
          allowNull: false,
          validate: {
            notEmpty: true, // don't allow empty strings
          },
        },
      });

      await Model.sync({ force: true });
      await Model.create({ name: 'World' });

      const error = await expect(
        Model.update({ name: '' }, { where: { id: 1 } }),
      ).to.be.rejectedWith(ValidationError);
      expect(error.get('name')[0].message).to.equal('Validation notEmpty on name failed');
    });

    it('should enforce a unique constraint', async () => {
      const Model = sequelize.define<TestModel, InferAttributes<TestModel, { omit: 'id' }>>(
        'model',
        {
          uniqueName: { type: DataTypes.STRING, unique: 'uniqueName' },
        },
      );
      const records = [{ uniqueName: 'unique name one' }, { uniqueName: 'unique name two' }];
      await Model.sync({ force: true });
      const instance0 = await Model.create(records[0]);
      expect(instance0).to.be.ok;
      const instance = await Model.create(records[1]);
      expect(instance).to.be.ok;
      const err = await expect(Model.update(records[0], { where: { id: instance.id } })).to.be
        .rejected;
      expect(err).to.be.an.instanceOf(Error);
      expect(err.errors).to.have.length(1);
      if (getTestDialect() === 'ibmi') {
        expect(err.errors[0].message).to.include('Duplicate key value specified');
      } else {
        expect(err.errors[0].path).to.include('uniqueName');
        expect(err.errors[0].message).to.include('must be unique');
      }
    });

    if (getTestDialect() !== 'ibmi') {
      it('should allow a custom unique constraint error message', async () => {
        const Model = sequelize.define<TestModel, InferAttributes<TestModel, { omit: 'id' }>>(
          'model',
          {
            uniqueName: {
              type: DataTypes.STRING,
              // @ts-expect-error -- TODO: the name should be optional in the types
              unique: { msg: 'custom unique error message' },
            },
          },
        );
        const records = [{ uniqueName: 'unique name one' }, { uniqueName: 'unique name two' }];
        await Model.sync({ force: true });
        const instance0 = await Model.create(records[0]);
        expect(instance0).to.be.ok;
        const instance = await Model.create(records[1]);
        expect(instance).to.be.ok;
        const err = await expect(Model.update(records[0], { where: { id: instance.id } })).to.be
          .rejected;
        expect(err).to.be.an.instanceOf(Error);
        expect(err.errors).to.have.length(1);
        expect(err.errors[0].path).to.include('uniqueName');
        expect(err.errors[0].message).to.equal('custom unique error message');
      });

      it('should handle multiple unique messages correctly', async () => {
        const Model = sequelize.define('model', {
          uniqueName1: {
            type: DataTypes.STRING,
            // @ts-expect-error -- TODO: the name should be optional in the types
            unique: { msg: 'custom unique error message 1' },
          },
          uniqueName2: {
            type: DataTypes.STRING,
            // @ts-expect-error -- TODO: the name should be optional in the types
            unique: { msg: 'custom unique error message 2' },
          },
        });
        const records = [
          { uniqueName1: 'unique name one', uniqueName2: 'unique name one' },
          { uniqueName1: 'unique name one', uniqueName2: 'this is ok' },
          { uniqueName1: 'this is ok', uniqueName2: 'unique name one' },
        ];
        await Model.sync({ force: true });
        const instance = await Model.create(records[0]);
        expect(instance).to.be.ok;
        const err0 = await expect(Model.create(records[1])).to.be.rejected;
        expect(err0).to.be.an.instanceOf(Error);
        expect(err0.errors).to.have.length(1);
        expect(err0.errors[0].path).to.include('uniqueName1');
        expect(err0.errors[0].message).to.equal('custom unique error message 1');

        const err = await expect(Model.create(records[2])).to.be.rejected;
        expect(err).to.be.an.instanceOf(Error);
        expect(err.errors).to.have.length(1);
        expect(err.errors[0].path).to.include('uniqueName2');
        expect(err.errors[0].message).to.equal('custom unique error message 2');
      });
    }
  });

  describe('#create', () => {
    describe('generic', () => {
      interface ProjectModel extends Model<
        InferAttributes<ProjectModel>,
        InferCreationAttributes<ProjectModel>
      > {
        id: CreationOptional<number>;
        name: CreationOptional<string>;
        setTask: HasOneSetAssociationMixin<TaskModel, number>;
      }

      let Project: ModelStatic<ProjectModel>;
      interface TaskModel extends Model<
        InferAttributes<TaskModel>,
        InferCreationAttributes<TaskModel>
      > {
        something: number | null;
        projectId: CreationOptional<number | null>;
        setProject: BelongsToSetAssociationMixin<ProjectModel, number>;
      }

      let Task: ModelStatic<TaskModel>;

      beforeEach(async () => {
        Project = sequelize.define<ProjectModel, InferAttributes<ProjectModel, { omit: 'id' }>>(
          'Project',
          {
            name: {
              type: DataTypes.STRING,
              allowNull: false,
              defaultValue: 'unknown',
              validate: {
                isIn: [['unknown', 'hello', 'test']],
              },
            },
          },
        );

        Task = sequelize.define<TaskModel, InferAttributes<TaskModel, { omit: 'projectId' }>>(
          'Task',
          {
            something: DataTypes.INTEGER,
          },
        );

        Project.hasOne(Task);
        Task.belongsTo(Project);

        await sequelize.sync({ force: true });
      });

      it('correctly throws an error using create method ', async () => {
        const error = await expect(Project.create({ name: 'nope' })).to.be.rejectedWith(
          ValidationError,
          'Validation isIn on name failed',
        );
        expect(error).to.have.ownProperty('name');
      });

      it('correctly validates using create method ', async () => {
        const project = await Project.create({});
        const task = await Task.create({ something: 1 });
        await project.setTask(task);
        await task.reload();

        expect(task.projectId).to.equal(project.id);
        await task.setProject(project);
        await task.reload();
        expect(task.projectId).to.equal(project.id);
      });
    });

    describe('explicitly validating primary/auto incremented columns', () => {
      it('should emit an error when we try to enter in a string for the id key without validation arguments', async () => {
        const User = sequelize.define('UserId', {
          id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
            validate: {
              isInt: true,
            },
          },
        });

        await User.sync({ force: true });

        const error = await expect(User.create({ id: 'helloworld' })).to.be.rejectedWith(
          ValidationError,
        );
        expect(error.get('id')[0].message).to.equal('Validation isInt on id failed');
      });

      it('should emit an error when we try to enter in a string for an auto increment key (not named id)', async () => {
        const User = sequelize.define('UserId', {
          username: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
            validate: {
              // @ts-expect-error -- TODO: "args" is missing in the types
              isInt: { args: true, msg: 'Username must be an integer!' },
            },
          },
        });

        await User.sync({ force: true });

        const error = await expect(
          User.create({ username: 'helloworldhelloworld' }),
        ).to.be.rejectedWith(ValidationError);
        expect(error.get('username')[0].message).to.equal('Username must be an integer!');
      });

      describe("primaryKey with the name as id with arguments for it's validatio", () => {
        let User: ModelStatic;

        beforeEach(async () => {
          User = sequelize.define('UserId', {
            id: {
              type: DataTypes.INTEGER,
              autoIncrement: true,
              primaryKey: true,
              validate: {
                // @ts-expect-error -- TODO: "args" is missing in the types
                isInt: { args: true, msg: 'ID must be an integer!' },
              },
            },
          });

          await User.sync({ force: true });
        });

        it('should emit an error when we try to enter in a string for the id key with validation arguments', async () => {
          const error = await expect(User.create({ id: 'helloworld' })).to.be.rejectedWith(
            ValidationError,
          );
          expect(error.get('id')[0].message).to.equal('ID must be an integer!');
        });

        it('should emit an error when we try to enter in a string for an auto increment key through .build().validate()', async () => {
          const user = User.build({ id: 'helloworld' });

          const err = await expect(user.validate()).to.be.rejected;
          expect(err.get('id')[0].message).to.equal('ID must be an integer!');
        });

        it('should emit an error when we try to .save()', async () => {
          const user = User.build({ id: 'helloworld' });

          const error = await expect(user.save()).to.be.rejectedWith(ValidationError);
          expect(error.get('id')[0].message).to.equal('ID must be an integer!');
        });
      });
    });

    describe('pass all paths when validating', () => {
      let Project: ModelStatic;
      let Task: ModelStatic;

      beforeEach(async () => {
        Project = sequelize.define('Project', {
          name: {
            type: DataTypes.STRING,
            allowNull: false,
            validate: {
              isIn: [['unknown', 'hello', 'test']],
            },
          },
          creatorName: {
            type: DataTypes.STRING,
            allowNull: false,
          },
          cost: {
            type: DataTypes.INTEGER,
            allowNull: false,
          },
        });

        Task = sequelize.define('Task', {
          something: DataTypes.INTEGER,
        });

        Project.hasOne(Task);
        Task.belongsTo(Project);

        await Project.sync({ force: true });
        await Task.sync({ force: true });
      });

      it('produce 3 errors', async () => {
        const error = await expect(Project.create({})).to.be.rejectedWith(ValidationError);
        delete error.stack; // longStackTraces
        expect(error.errors).to.have.length(3);
      });
    });

    describe('not null schema validation', () => {
      let Project: ModelStatic;

      beforeEach(async () => {
        Project = sequelize.define('Project', {
          name: {
            type: DataTypes.STRING,
            allowNull: false,
            validate: {
              isIn: [['unknown', 'hello', 'test']], // important to be
            },
          },
        });

        await sequelize.sync({ force: true });
      });

      it('correctly throws an error using create method ', async () => {
        await Project.create({}).then(
          () => {
            throw new Error('Validation must be failed');
          },
          () => {
            // fail is ok
          },
        );
      });

      it('correctly throws an error using create method with default generated messages', async () => {
        const error = await expect(Project.create({})).to.be.rejectedWith(ValidationError);
        expect(error).to.have.property('name', 'SequelizeValidationError');
        expect(error.message).equal('notNull violation: Project.name cannot be null');
        expect(error.errors).to.be.an('array').and.have.length(1);
        expect(error.errors[0]).to.have.property('message', 'Project.name cannot be null');
      });
    });
  });

  it('correctly validates using custom validation methods', async () => {
    const User = sequelize.define(`User${rand()}`, {
      name: {
        type: DataTypes.STRING,
        validate: {
          customFn(val: unknown, next: (error?: string) => void) {
            if (val !== '2') {
              next("name should equal '2'");
            } else {
              next();
            }
          },
        },
      },
    });

    const failingUser = User.build({ name: '3' });

    const error = await expect(failingUser.validate()).to.be.rejected;
    expect(error).to.be.an.instanceOf(Error);
    expect(error.get('name')[0].message).to.equal("name should equal '2'");

    const successfulUser = User.build({ name: '2' });

    await expect(successfulUser.validate()).not.to.be.rejected;
  });

  it('supports promises with custom validation methods', async () => {
    const User = sequelize.define(`User${rand()}`, {
      name: {
        type: DataTypes.STRING,
        validate: {
          async customFn(val: unknown) {
            await User.findAll();
            if (val === 'error') {
              throw new Error('Invalid username');
            }
          },
        },
      },
    });

    await User.sync();
    const error = await expect(User.build({ name: 'error' }).validate()).to.be.rejected;
    expect(error).to.be.instanceof(ValidationError);
    expect(error.get('name')[0].message).to.equal('Invalid username');

    await expect(User.build({ name: 'no error' }).validate()).not.to.be.rejected;
  });

  it('skips other validations if allowNull is true and the value is null', async () => {
    const User = sequelize.define(`User${rand()}`, {
      age: {
        type: DataTypes.INTEGER,
        allowNull: true,
        validate: {
          // @ts-expect-error -- TODO: the types only accept an array
          min: { args: 0, msg: 'must be positive' },
        },
      },
    });

    const error = await expect(User.build({ age: -1 }).validate()).to.be.rejected;

    expect(error.get('age')[0].message).to.equal('must be positive');
  });

  it('validates a model with custom model-wide validation methods', async () => {
    interface FooModel extends Model<InferAttributes<FooModel>, InferCreationAttributes<FooModel>> {
      field1: number | null;
      field2: number | null;
    }

    const Foo = sequelize.define<FooModel>(
      `Foo${rand()}`,
      {
        field1: {
          type: DataTypes.INTEGER,
          allowNull: true,
        },
        field2: {
          type: DataTypes.INTEGER,
          allowNull: true,
        },
      },
      {
        validate: {
          xnor() {
            if ((this.field1 === null) === (this.field2 === null)) {
              throw new Error('xnor failed');
            }
          },
        },
      },
    );

    const error = await expect(Foo.build({ field1: null, field2: null }).validate()).to.be.rejected;

    expect(error.get('xnor')[0].message).to.equal('xnor failed');

    await expect(Foo.build({ field1: 33, field2: null }).validate()).not.to.be.rejected;
  });

  it('validates model with a validator whose arg is an Array successfully twice in a row', async () => {
    const Foo = sequelize.define(`Foo${rand()}`, {
      bar: {
        type: DataTypes.STRING,
        validate: {
          isIn: [['a', 'b']],
        },
      },
    });
    const foo = Foo.build({ bar: 'a' });
    await expect(foo.validate()).not.to.be.rejected;
    await expect(foo.validate()).not.to.be.rejected;
  });

  it('validates enums', async () => {
    const values = ['value1', 'value2'];

    const Bar = sequelize.define(`Bar${rand()}`, {
      field: {
        type: DataTypes.ENUM(values),
        validate: {
          isIn: [values],
        },
      },
    });

    const failingBar = Bar.build({ field: 'value3' });

    const errors = await expect(failingBar.validate()).to.be.rejected;
    expect(errors.get('field')).to.have.length(2);
    expect(errors.get('field')[0].message).to.equal(
      `'value3' is not a valid choice for enum [ 'value1', 'value2' ]`,
    );
    expect(errors.get('field')[1].message).to.equal(`Validation isIn on field failed`);
  });

  it('skips validations for the given fields', async () => {
    const values = ['value1', 'value2'];

    const Bar = sequelize.define(`Bar${rand()}`, {
      field: {
        type: DataTypes.ENUM(values),
        validate: {
          isIn: [values],
        },
      },
    });

    const failingBar = Bar.build({ field: 'value3' });

    await expect(failingBar.validate({ skip: ['field'] })).not.to.be.rejected;
  });

  it('skips validations for fields with value that is BaseExpression', async () => {
    const values = ['value1', 'value2'];

    const Bar = sequelize.define(`Bar${rand()}`, {
      field: {
        type: DataTypes.ENUM(values),
        validate: {
          isIn: [values],
        },
      },
    });

    const failingBar = Bar.build({ field: sequelize.literal('5 + 1') });

    await expect(failingBar.validate()).not.to.be.rejected;
  });

  it('raises an error if saving a different value into an immutable field', async () => {
    const User = sequelize.define('User', {
      name: {
        type: DataTypes.STRING,
        validate: {
          isImmutable: true,
        },
      },
    });

    await User.sync({ force: true });
    const user = await User.create({ name: 'RedCat' });
    expect(user.getDataValue('name')).to.equal('RedCat');
    user.setDataValue('name', 'YellowCat');
    const errors = await expect(user.save()).to.be.rejected;
    expect(errors.get('name')[0].message).to.eql('Validation isImmutable on name failed');
  });

  it('allows setting an immutable field if the record is unsaved', async () => {
    const User = sequelize.define('User', {
      name: {
        type: DataTypes.STRING,
        validate: {
          isImmutable: true,
        },
      },
    });

    const user = User.build({ name: 'RedCat' });
    expect(user.getDataValue('name')).to.equal('RedCat');

    user.setDataValue('name', 'YellowCat');
    await expect(user.validate()).not.to.be.rejected;
  });

  it('raises an error for array on a STRING', async () => {
    const User = sequelize.define('User', {
      email: {
        type: DataTypes.STRING,
      },
    });

    await expect(
      User.build({
        email: ['iama', 'dummy.com'],
      }).validate(),
    ).to.be.rejectedWith(ValidationError);
  });

  it('raises an error for array on a STRING(20)', async () => {
    const User = sequelize.define('User', {
      email: {
        type: DataTypes.STRING(20),
      },
    });

    await expect(
      User.build({
        email: ['iama', 'dummy.com'],
      }).validate(),
    ).to.be.rejectedWith(ValidationError);
  });

  it('raises an error for array on a TEXT', async () => {
    const User = sequelize.define('User', {
      email: {
        type: DataTypes.TEXT,
      },
    });

    await expect(
      User.build({
        email: ['iama', 'dummy.com'],
      }).validate(),
    ).to.be.rejectedWith(ValidationError);
  });

  it('raises an error for {} on a STRING', async () => {
    const User = sequelize.define('User', {
      email: {
        type: DataTypes.STRING,
      },
    });

    await expect(
      User.build({
        email: { lol: true },
      }).validate(),
    ).to.be.rejectedWith(ValidationError);
  });

  it('raises an error for {} on a STRING(20)', async () => {
    const User = sequelize.define('User', {
      email: {
        type: DataTypes.STRING(20),
      },
    });

    await expect(
      User.build({
        email: { lol: true },
      }).validate(),
    ).to.be.rejectedWith(ValidationError);
  });

  it('raises an error for {} on a TEXT', async () => {
    const User = sequelize.define('User', {
      email: {
        type: DataTypes.TEXT,
      },
    });

    await expect(
      User.build({
        email: { lol: true },
      }).validate(),
    ).to.be.rejectedWith(ValidationError);
  });

  it('does not raise an error for null on a STRING (where null is allowed)', async () => {
    const User = sequelize.define('User', {
      email: {
        type: DataTypes.STRING,
      },
    });

    await expect(
      User.build({
        email: null,
      }).validate(),
    ).not.to.be.rejected;
  });

  it('validates VIRTUAL fields', async () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      password_hash: string | null;
      salt: string | null;
      password: unknown;
    }

    const User = sequelize.define<UserModel>('user', {
      password_hash: DataTypes.STRING,
      salt: DataTypes.STRING,
      password: {
        type: DataTypes.VIRTUAL,
        set(this: UserModel, val) {
          this.setDataValue('password', val);
          this.setDataValue('password_hash', this.salt + val);
        },
        validate: {
          isLongEnough(val: string) {
            if (val.length < 7) {
              throw new Error('Please choose a longer password');
            }
          },
        },
      },
    });

    await Promise.all([
      expect(
        User.build({
          password: 'short',
          salt: '42',
        }).validate(),
      ).to.be.rejected.then(errors => {
        expect(errors.get('password')[0].message).to.equal('Please choose a longer password');
      }),
      expect(
        User.build({
          password: 'loooooooong',
          salt: '42',
        }).validate(),
      ).not.to.be.rejected,
    ]);
  });

  it('allows me to add custom validation functions to validator.js', async () => {
    // @ts-expect-error -- missing in the types
    sequelize.Validator.extend('isExactly7Characters', (val: string) => {
      return val.length === 7;
    });

    const User = sequelize.define('User', {
      name: {
        type: DataTypes.STRING,
        validate: {
          isExactly7Characters: true,
        },
      },
    });

    await expect(
      User.build({
        name: 'abcdefg',
      }).validate(),
    ).not.to.be.rejected;

    const errors = await expect(
      User.build({
        name: 'a',
      }).validate(),
    ).to.be.rejected;

    expect(errors.get('name')[0].message).to.equal(
      'Validation isExactly7Characters on name failed',
    );
  });
});
