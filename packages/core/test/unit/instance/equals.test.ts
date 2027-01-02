import type { CreationOptional, InferAttributes, InferCreationAttributes } from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize } from '../../support.js';

describe('Model#equals()', () => {
  const vars = beforeAll2(() => {
    class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
      declare id: CreationOptional<number>;
      declare username: string;
    }

    class Project extends Model<InferAttributes<Project>, InferCreationAttributes<Project>> {
      declare id: CreationOptional<number>;
      declare title: string;
    }

    class Token extends Model<InferAttributes<Token>, InferCreationAttributes<Token>> {
      declare id: Buffer;
    }

    User.init({ username: DataTypes.STRING }, { sequelize });
    Project.init({ title: DataTypes.STRING }, { sequelize });
    Token.init({ id: { type: DataTypes.BLOB, primaryKey: true } }, { sequelize });

    return { User, Project, Token };
  });

  it('returns true when comparing an instance to itself', () => {
    const user = vars.User.build({ id: 1, username: 'alice' });
    expect(user.equals(user)).to.be.true;
  });

  it('returns true when two instances of the same model share the same primary key', () => {
    const user1 = vars.User.build({ id: 1, username: 'alice' });
    const user2 = vars.User.build({ id: 1, username: 'alice' });
    expect(user1.equals(user2)).to.be.true;
  });

  it('returns false when two instances of the same model have different primary keys', () => {
    const user1 = vars.User.build({ id: 1, username: 'alice' });
    const user2 = vars.User.build({ id: 2, username: 'alice' });
    expect(user1.equals(user2)).to.be.false;
  });

  it('treats 0 and -0 as the same primary key', () => {
    const user1 = vars.User.build({ id: 0, username: 'alice' });
    const user2 = vars.User.build({ id: -0, username: 'alice' });
    expect(user1.equals(user2)).to.be.true;
  });

  it('compares binary primary keys by their content', () => {
    const token = vars.Token.build({ id: Buffer.from('a') });
    expect(token.equals(vars.Token.build({ id: Buffer.from('a') }))).to.be.true;
    expect(token.equals(vars.Token.build({ id: Buffer.from('b') }))).to.be.false;
  });

  it('returns false when comparing instances of different models, even with the same primary key', () => {
    const user = vars.User.build({ id: 1, username: 'alice' });
    const project = vars.Project.build({ id: 1, title: 'sequelize' });
    expect((user as Model).equals(project)).to.be.false;
  });

  it('returns false when comparing to a non-Model value', () => {
    type User = InstanceType<typeof vars.User>;
    const user = vars.User.build({ id: 1, username: 'alice' });
    expect(user.equals(null as unknown as User)).to.be.false;
    expect(user.equals(undefined as unknown as User)).to.be.false;
    expect(user.equals({ id: 1 } as unknown as User)).to.be.false;
  });
});
