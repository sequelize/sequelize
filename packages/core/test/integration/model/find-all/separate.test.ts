import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { sequelize } from '../../support.js';

describe('Model', () => {
  describe('findAll', () => {
    describe('separate with limit', () => {
      it('should not throw syntax error (union)', async () => {
        // #9813 testcase
        const Project = sequelize.define<any>('Project', { name: DataTypes.STRING });
        const LevelTwo = sequelize.define('LevelTwo', { name: DataTypes.STRING });
        const LevelThree = sequelize.define('LevelThree', { type: DataTypes.INTEGER });

        Project.hasMany(LevelTwo);
        LevelTwo.belongsTo(Project);

        LevelTwo.hasMany(LevelThree, { as: 'type_ones' });
        LevelTwo.hasMany(LevelThree, { as: 'type_twos' });
        LevelThree.belongsTo(LevelTwo);

        await sequelize.sync({ force: true });

        const [project, level21, level22] = await Promise.all([
          Project.create({ name: 'testProject' }),
          LevelTwo.create({ name: 'testL21' }),
          LevelTwo.create({ name: 'testL22' }),
        ]);

        await Promise.all([project.addLevelTwo(level21), project.addLevelTwo(level22)]);

        // one include case
        const projects0 = await Project.findAll({
          where: { name: 'testProject' },
          include: [
            {
              model: LevelTwo,
              include: [
                {
                  model: LevelThree,
                  as: 'type_ones',
                  where: { type: 0 },
                  separate: true,
                  limit: 1,
                  order: [['createdAt', 'DESC']],
                },
              ],
            },
          ],
        });

        expect(projects0).to.have.length(1);
        expect(projects0[0].levelTwos).to.have.length(2);
        expect(projects0[0].levelTwos[0].type_ones).to.have.length(0);
        expect(projects0[0].levelTwos[1].type_ones).to.have.length(0);

        // two includes case
        const projects = await Project.findAll({
          where: { name: 'testProject' },
          include: [
            {
              model: LevelTwo,
              include: [
                {
                  model: LevelThree,
                  as: 'type_ones',
                  where: { type: 0 },
                  separate: true,
                  limit: 1,
                  order: [['createdAt', 'DESC']],
                },
                {
                  model: LevelThree,
                  as: 'type_twos',
                  where: { type: 1 },
                  separate: true,
                  limit: 1,
                  order: [['createdAt', 'DESC']],
                },
              ],
            },
          ],
        });

        expect(projects).to.have.length(1);
        expect(projects[0].levelTwos).to.have.length(2);
        expect(projects[0].levelTwos[0].type_ones).to.have.length(0);
        expect(projects[0].levelTwos[1].type_ones).to.have.length(0);
      });

      it('returns equal rows, and sorts the rows', async () => {
        const User = sequelize.define<any>('User');
        const Log = sequelize.define(
          'Log',
          { message: DataTypes.STRING },
          { noPrimaryKey: true, timestamps: false },
        );

        User.hasMany(Log, { as: 'logs', foreignKey: 'userId' });

        await sequelize.sync({ force: true });
        await User.bulkCreate([{ id: 1 }, { id: 2 }]);
        await Log.bulkCreate([
          { message: 'a', userId: 1 },
          { message: 'b', userId: 1 },
          { message: 'b', userId: 1 },
          { message: 'b', userId: 2 },
          { message: 'b', userId: 2 },
        ]);

        const users = await User.findAll({
          include: [
            { association: 'logs', separate: true, limit: 3, order: [['message', 'DESC']] },
          ],
          order: [['id', 'ASC']],
        });

        expect(users.map(user => user.logs.map((log: any) => log.message))).to.deep.equal([
          ['b', 'b', 'a'],
          ['b', 'b'],
        ]);
      });
    });
  });
});
