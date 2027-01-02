import type {
  AbstractQuery,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import sinon from 'sinon';
import { createSingleTestSequelizeInstance, getTestDialect, sequelize } from '../../support.js';

const dialect = getTestDialect();

if (dialect.startsWith('postgres')) {
  describe('[POSTGRES Specific] Regressions', () => {
    it('properly fetch OIDs after sync, #8749', async () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        active: boolean | null;
      }

      const User = sequelize.define<UserModel>('User', {
        active: DataTypes.BOOLEAN,
      });

      /**
       * This Model is important, sync will try to fetch OIDs after each ENUM model sync
       * Having ENUM in this model will force OIDs re-fetch
       * We are testing that OID refresh keep base type intact
       */

      const Media = sequelize.define('Media', {
        type: DataTypes.ENUM(['image', 'video', 'audio']),
      });

      User.hasMany(Media);
      Media.belongsTo(User);

      await sequelize.sync({ force: true });

      const user1 = await User.create({ active: true });
      expect(user1.active).to.be.true;
      expect(user1.get('active')).to.be.true;

      const user0 = await User.findOne({ rejectOnEmpty: true });
      expect(user0.active).to.be.true;
      expect(user0.get('active')).to.be.true;

      const user = await User.findOne({ raw: true, rejectOnEmpty: true });
      expect(user.active).to.be.true;
    });

    it('does not overlap enum lookups on a transaction connection', async () => {
      const customSequelize = createSingleTestSequelizeInstance();
      const { Query } = customSequelize.dialect;
      let running = 0;
      let maxRunning = 0;

      // pg deprecates, and pg@9 removes, sending a query to a client that is still running one
      const run = Query.prototype.run;
      const stub = sinon.stub(Query.prototype, 'run').callsFake(async function fakeRun(
        this: AbstractQuery,
        ...args
      ) {
        running++;
        maxRunning = Math.max(maxRunning, running);
        try {
          return await run.apply(this, args);
        } finally {
          running--;
        }
      });

      try {
        await customSequelize.transaction(async transaction => {
          await customSequelize.queryInterface.createTable(
            'enum_lookups',
            {
              status: DataTypes.ENUM('draft', 'published'),
              visibility: DataTypes.ENUM('public', 'private'),
              format: DataTypes.ENUM('audio', 'video'),
            },
            { transaction },
          );
        });
      } finally {
        stub.restore();
      }

      expect(maxRunning).to.equal(1);
    });
  });
}
