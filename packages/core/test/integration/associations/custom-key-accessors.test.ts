import type { AttributeOptions, ModelStatic } from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

function prefixedKey(name: string, prefix: string): AttributeOptions {
  return {
    type: DataTypes.STRING(20),
    get() {
      const value = this.getDataValue(name);

      return value == null ? value : `${prefix}-${value}`;
    },
    set(value) {
      this.setDataValue(name, value == null ? value : String(value).replace(`${prefix}-`, ''));
    },
  };
}

describe('Associations of models whose keys have a getter and a setter', () => {
  setResetMode('destroy');

  for (const hasForeignKeyAccessors of [false, true]) {
    describe(`foreign keys ${hasForeignKeyAccessors ? 'with' : 'without'} a getter and a setter`, () => {
      const vars = beforeAll2(async () => {
        const userId = hasForeignKeyAccessors ? { userId: prefixedKey('userId', 'user') } : {};
        const User: ModelStatic<any> = sequelize.define('User', {
          id: { ...prefixedKey('id', 'user'), primaryKey: true },
        });
        const Email: ModelStatic<any> = sequelize.define('Email', {
          id: { ...prefixedKey('id', 'email'), primaryKey: true },
          ...userId,
        });
        const Profile: ModelStatic<any> = sequelize.define('Profile', {
          id: { ...prefixedKey('id', 'profile'), primaryKey: true },
          ...userId,
        });
        const Passport: ModelStatic<any> = sequelize.define('Passport', {
          id: { ...prefixedKey('id', 'passport'), primaryKey: true },
          ...userId,
        });
        const Role: ModelStatic<any> = sequelize.define('Role', {
          id: { ...prefixedKey('id', 'role'), primaryKey: true },
        });
        const UserRole: ModelStatic<any> = sequelize.define('UserRole', {
          ...userId,
          ...(hasForeignKeyAccessors ? { roleId: prefixedKey('roleId', 'role') } : undefined),
        });

        User.hasMany(Email, { foreignKey: 'userId', inverse: 'user' });
        User.hasOne(Profile, { foreignKey: 'userId', inverse: 'user' });
        User.hasOne(Passport, {
          foreignKey: { name: 'userId', allowNull: false },
          inverse: 'user',
        });
        User.belongsToMany(Role, {
          through: UserRole,
          foreignKey: 'userId',
          otherKey: 'roleId',
          inverse: 'users',
        });
        await sequelize.sync({ force: true });

        return { Email, Passport, Profile, Role, User, UserRole };
      });

      it('supports the mixins of hasMany', async () => {
        const { Email, User } = vars;
        const user = await User.create({ id: 'user-1' });
        const [email2, email3] = await Promise.all([
          Email.create({ id: 'email-2' }),
          Email.create({ id: 'email-3' }),
        ]);

        await user.addEmail(email2);
        expect((await email2.reload()).getDataValue('userId')).to.equal('1');
        expect(await user.hasEmail(email2)).to.be.true;
        expect(await user.countEmails()).to.equal(1);

        await user.setEmails([email2, email3]);
        expect(await user.countEmails()).to.equal(2);

        await user.removeEmail(email2);
        expect((await user.getEmails()).map((email: any) => email.id)).to.deep.equal(['email-3']);

        await user.setEmails([email2]);
        expect((await user.getEmails()).map((email: any) => email.id)).to.deep.equal(['email-2']);

        await user.addEmail('email-3');
        expect(await user.countEmails()).to.equal(2);

        const email4 = await user.createEmail({ id: 'email-4' });
        expect(email4.getDataValue('userId')).to.equal('1');
        expect(await user.countEmails()).to.equal(3);
      });

      it('supports separate includes', async () => {
        const { User } = vars;
        const user = await User.create({ id: 'user-1' });
        await user.createEmail({ id: 'email-2' });

        const [foundUser] = await User.findAll({
          include: [{ association: 'emails', separate: true }],
        });
        expect(foundUser.emails.map((email: any) => email.id)).to.deep.equal(['email-2']);
      });

      it('supports the mixins of hasOne', async () => {
        const { Profile, User } = vars;
        const user = await User.create({ id: 'user-1' });
        const profile2 = await Profile.create({ id: 'profile-2' });

        await user.setProfile(profile2);
        expect((await profile2.reload()).getDataValue('userId')).to.equal('1');
        expect((await user.getProfile()).id).to.equal('profile-2');

        await user.createProfile({ id: 'profile-3' });
        const profile3 = await Profile.findOne({ where: { id: '3' } });
        expect(profile3.getDataValue('userId')).to.equal('1');
      });

      for (const primaryKey of ['passport-2', '2']) {
        it(`does not delete a hasOne target that is set again using the primary key "${primaryKey}"`, async () => {
          const { Passport, User } = vars;
          const user = await User.create({ id: 'user-1' });
          await user.createPassport({ id: 'passport-2' });

          const passport = await user.setPassport(primaryKey);
          expect(passport.id).to.equal('passport-2');
          expect(await Passport.count()).to.equal(1);
        });
      }

      it('supports the mixins of belongsTo', async () => {
        const { Email, User } = vars;
        const [user1, email2] = await Promise.all([
          User.create({ id: 'user-1' }),
          Email.create({ id: 'email-2' }),
        ]);

        await email2.setUser(user1);
        expect(email2.getDataValue('userId')).to.equal('1');
        expect((await email2.getUser()).id).to.equal('user-1');

        await email2.createUser({ id: 'user-3' });
        expect((await email2.reload()).getDataValue('userId')).to.equal('3');
        expect((await email2.getUser()).id).to.equal('user-3');
      });

      it('supports the mixins of belongsToMany', async () => {
        const { Role, User, UserRole } = vars;
        const user = await User.create({ id: 'user-1' });
        const [role2, role3] = await Promise.all([
          Role.create({ id: 'role-2' }),
          Role.create({ id: 'role-3' }),
        ]);

        await user.addRole(role2);
        const throughRow = await UserRole.findOne();
        expect(throughRow.getDataValue('userId')).to.equal('1');
        expect(throughRow.getDataValue('roleId')).to.equal('2');
        expect(await user.hasRole(role2)).to.be.true;
        expect(await user.hasRole(role3)).to.be.false;

        await user.addRole(role2);
        expect(await user.countRoles()).to.equal(1);

        await user.setRoles([role2, role3]);
        expect(await user.countRoles()).to.equal(2);

        await user.removeRole(role2);
        expect((await user.getRoles()).map((role: any) => role.id)).to.deep.equal(['role-3']);

        await user.setRoles([role2]);
        expect((await user.getRoles()).map((role: any) => role.id)).to.deep.equal(['role-2']);

        await user.addRole('role-3');
        expect(await user.countRoles()).to.equal(2);

        await user.createRole({ id: 'role-4' });
        expect(await user.countRoles()).to.equal(3);
      });
    });
  }
});
