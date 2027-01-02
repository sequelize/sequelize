import type { InferAttributes, InferCreationAttributes, Model, ModelStatic } from '@sequelize/core';
import { DataTypes, sql } from '@sequelize/core';
import { expect } from 'chai';
import { getTestDialect, sequelize } from '../../support.js';

const dialect = getTestDialect();

if (dialect === 'sqlite3') {
  describe('[SQLITE Specific] JSON functions', () => {
    interface UserModel extends Model<
      InferAttributes<UserModel>,
      InferCreationAttributes<UserModel>
    > {
      username: string | null;
      emergency_contact: { name: string } | string[] | null;
    }

    let User: ModelStatic<UserModel>;

    beforeEach(async () => {
      User = sequelize.define<UserModel>('User', {
        username: DataTypes.STRING,
        emergency_contact: DataTypes.JSON,
      });
      await User.sync({ force: true });
    });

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
}
