import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  ModelStatic,
} from '@sequelize/core';
import { DataTypes, ManualOnDelete, Model } from '@sequelize/core';
import { Attribute, BelongsTo, PrimaryKey } from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize } from '../../support.js';
import { setResetMode } from '../support.js';

const options = { manualOnDelete: ManualOnDelete.all };

function recordDestroyedIds(model: ModelStatic): unknown[] {
  const ids: unknown[] = [];
  model.hooks.addListener('beforeDestroyMany', instances => {
    ids.push(...instances.map(instance => instance.get('id')));
  });

  return ids;
}

function cascade(source: ModelStatic, target: ModelStatic, name: string) {
  BelongsTo(() => target, {
    foreignKey: { name, onDelete: 'CASCADE' },
    foreignKeyConstraints: false,
  })(source.prototype, name.replace('Id', ''));
}

describe('ModelRepository cascades between rows that reference each other', () => {
  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    class Person extends Model<InferAttributes<Person>, InferCreationAttributes<Person>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.INTEGER)
      declare managerId: number | null;

      @Attribute(DataTypes.INTEGER)
      declare teamId: number | null;
    }

    class Team extends Model<InferAttributes<Team>, InferCreationAttributes<Team>> {
      declare id: CreationOptional<number>;

      @Attribute(DataTypes.INTEGER)
      declare leaderId: number | null;
    }

    cascade(Person, Person, 'managerId');
    cascade(Person, Team, 'teamId');
    cascade(Team, Person, 'leaderId');

    sequelize.addModels([Person, Team]);

    await sequelize.sync({ force: true });

    return { Person, Team };
  });

  afterEach(() => {
    vars.Person.hooks.removeAllListeners();
    vars.Team.hooks.removeAllListeners();
  });

  it('destroys a row that references itself', async () => {
    const { Person } = vars;
    const person = await Person.create({ id: 1, managerId: 1 });
    await Person.create({ id: 2 });

    expect(await Person.modelRepository._UNSTABLE_destroy(person, options)).to.equal(1);
    expect((await Person.findAll()).map(({ id }) => id)).to.deep.equal([2]);
  });

  it('destroys each row of a cycle in one table once', async () => {
    const { Person } = vars;
    const person = await Person.create({ id: 1, managerId: 3 });
    await Person.bulkCreate([
      { id: 2, managerId: 1 },
      { id: 3, managerId: 2 },
      { id: 4, managerId: 2 },
      { id: 5 },
    ]);
    const destroyedIds = recordDestroyedIds(Person);

    await Person.modelRepository._UNSTABLE_destroy(person, options);

    expect(destroyedIds).to.have.members([1, 2, 3, 4]);
    expect((await Person.findAll()).map(({ id }) => id)).to.deep.equal([5]);
  });

  it('destroys rows with the same id in a cycle between two tables', async () => {
    const { Person, Team } = vars;
    const team = await Team.create({ id: 1, leaderId: 1 });
    await Person.create({ id: 1, teamId: 1 });
    const destroyedPersonIds = recordDestroyedIds(Person);
    const destroyedTeamIds = recordDestroyedIds(Team);

    await Team.modelRepository._UNSTABLE_destroy(team, options);

    expect(destroyedPersonIds).to.deep.equal([1]);
    expect(destroyedTeamIds).to.deep.equal([1]);
    expect(await Person.count()).to.equal(0);
    expect(await Team.count()).to.equal(0);
  });

  it('supports cycles in _UNSTABLE_bulkDestroy', async () => {
    const { Person } = vars;
    await Person.bulkCreate([{ id: 1, managerId: 2 }, { id: 2, managerId: 1 }, { id: 3 }]);

    await Person.modelRepository._UNSTABLE_bulkDestroy({ where: { id: 1 }, ...options });

    expect((await Person.findAll()).map(({ id }) => id)).to.deep.equal([3]);
  });
});

if (sequelize.dialect.supports.dataTypes.BIGINT) {
  describe('ModelRepository cascades between rows with a BIGINT primary key', () => {
    setResetMode('destroy');

    const vars = beforeAll2(async () => {
      class Node extends Model<InferAttributes<Node>, InferCreationAttributes<Node>> {
        @Attribute(DataTypes.BIGINT)
        @PrimaryKey
        declare id: bigint | string;

        @Attribute(DataTypes.BIGINT)
        declare parentId: bigint | string | null;
      }

      cascade(Node, Node, 'parentId');
      sequelize.addModels([Node]);
      await sequelize.sync({ force: true });

      return { Node };
    });

    it('recognizes the row of an instance whose id is a bigint', async () => {
      const { Node } = vars;
      await Node.create({ id: '1', parentId: '1' });
      const destroyedIds = recordDestroyedIds(Node);

      await Node.modelRepository._UNSTABLE_destroy(
        Node.build({ id: 1n }, { isNewRecord: false }),
        options,
      );

      expect(destroyedIds).to.deep.equal([1n]);
      expect(await Node.count()).to.equal(0);
    });
  });
}
