import type { Model, ModelStatic } from '@sequelize/core';
import { DataTypes, Op, sql } from '@sequelize/core';
import { expect } from 'chai';
import { getTestDialect, sequelize } from '../../support.js';

const dialect = getTestDialect();

if (dialect === 'sqlite3') {
  describe('[SQLITE Specific] DAO', () => {
    interface UserModel extends Model {
      username: string | null;
      emergency_contact: { name: string } | string[] | null;
      emergencyContact: unknown;
      dateField: Date | null;
      createdAt: Date;
      projects?: Model[];
    }

    let User: ModelStatic<UserModel>;
    let Project: ModelStatic;

    beforeEach(async () => {
      User = sequelize.define<UserModel>('User', {
        username: DataTypes.STRING,
        emergency_contact: DataTypes.JSON,
        emergencyContact: DataTypes.JSON,
        dateField: {
          type: DataTypes.DATE,
          field: 'date_field',
        },
      });
      Project = sequelize.define('project', {
        dateField: {
          type: DataTypes.DATE,
          field: 'date_field',
        },
      });

      User.hasMany(Project);
      await sequelize.sync({ force: true });
    });

    describe('findAll', () => {
      it('handles dates correctly', async () => {
        const user = User.build({ username: 'user' });

        user.dataValues.createdAt = new Date(2011, 4, 4);

        await user.save();
        await User.create({ username: 'new user' });

        const users = await User.findAll({
          where: { createdAt: { [Op.gt]: new Date(2012, 1, 1) } },
        });

        expect(users).to.have.length(1);
      });

      it('handles dates with aliasses correctly #3611', async () => {
        await User.create({
          dateField: new Date(2010, 10, 10),
        });

        const obj = await User.findAll();
        const user = obj[0];
        expect(user.get('dateField')).to.be.an.instanceof(Date);
        expect(user.get('dateField')).to.equalTime(new Date(2010, 10, 10));
      });

      it('handles dates in includes correctly #2644', async () => {
        await User.create(
          {
            projects: [{ dateField: new Date(1990, 5, 5) }],
          },
          { include: [Project] },
        );

        const obj = await User.findAll({
          include: [Project],
        });

        const user = obj[0];
        expect(user.projects![0].get('dateField')).to.be.an.instanceof(Date);
        expect(user.projects![0].get('dateField')).to.equalTime(new Date(1990, 5, 5));
      });
    });

    describe('json', () => {
      it('should be able to retrieve a row with json_extract function', async () => {
        await Promise.all([
          User.create({ username: 'swen', emergency_contact: { name: 'kate' } }),
          User.create({ username: 'anna', emergency_contact: { name: 'joe' } }),
        ]);

        const user = await User.findOne({
          where: sql.where(sql.literal(`json_extract(emergency_contact, '$.name')`), 'kate'),
          attributes: ['username', 'emergency_contact'],
          rejectOnEmpty: true,
        });

        expect(user.emergency_contact).to.deep.equal({ name: 'kate' });
      });

      it('should be able to retrieve a row by json_type function', async () => {
        await Promise.all([
          User.create({ username: 'swen', emergency_contact: { name: 'kate' } }),
          User.create({ username: 'anna', emergency_contact: ['kate', 'joe'] }),
        ]);

        const user = await User.findOne({
          where: sql.where(sql.literal('json_type(emergency_contact)'), 'array'),
          attributes: ['username', 'emergency_contact'],
          rejectOnEmpty: true,
        });

        expect(user.username).to.equal('anna');
      });
    });

    describe('regression tests', () => {
      it('do not crash while parsing unique constraint errors', async () => {
        const Payments = sequelize.define('payments', {});

        await Payments.sync({ force: true });

        await expect(Payments.bulkCreate([{ id: 1 }, { id: 1 }], { ignoreDuplicates: false })).to
          .eventually.be.rejected;
      });
    });
  });
}
