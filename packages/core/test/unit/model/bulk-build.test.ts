import type { BuildOptions } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize } from '../../support.js';

describe('Model.bulkBuild', () => {
  const vars = beforeAll2(() => {
    const User = sequelize.define('User', { name: DataTypes.STRING });
    const Task = sequelize.define('Task', { title: DataTypes.STRING });
    const Tag = sequelize.define('Tag', { title: DataTypes.STRING });
    User.hasMany(Task, { as: 'tasks', foreignKey: 'userId' });
    User.belongsToMany(Tag, { as: 'tags', through: 'UserTag' });

    return { User, Task, Tag };
  });

  it('builds the included models', () => {
    const { User, Task, Tag } = vars;
    const users = User.bulkBuild(
      [
        { name: 'a', tasks: [{ title: 'task-a' }], tags: [{ title: 'tag-a' }] },
        { name: 'b', tasks: [{ title: 'task-b' }], tags: [{ title: 'tag-b' }] },
      ],
      { include: ['tasks', 'tags'] },
    );

    for (const [i, name] of ['a', 'b'].entries()) {
      const [task] = users[i].get('tasks') as unknown[];
      const [tag] = users[i].get('tags') as unknown[];
      expect(task).to.be.instanceOf(Task);
      expect(task).to.have.property('title', `task-${name}`);
      expect(tag).to.be.instanceOf(Tag);
      expect(tag).to.have.property('title', `tag-${name}`);
    }
  });

  it('does not change the lists of the caller', () => {
    const attributes = ['name'];
    const include = [{ association: 'tasks', separate: true, attributes: ['title'] }];

    // `attributes` is an internal option that is not part of BuildOptions
    vars.User.bulkBuild([{ name: 'a' }], { attributes, include } as BuildOptions);

    expect(attributes).to.deep.equal(['name']);
    expect(include).to.deep.equal([
      { association: 'tasks', separate: true, attributes: ['title'] },
    ]);
  });
});
