import type {
  AbstractQuery,
  InferAttributes,
  InferCreationAttributes,
  Model,
  TableName,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import type { PostgresQueryInterface } from '@sequelize/postgres';
import { expect } from 'chai';
import sinon from 'sinon';
import { createSingleTestSequelizeInstance, getTestDialect, sequelize } from '../../support.js';

const dialect = getTestDialect();

const queryInterface = sequelize.queryInterface as PostgresQueryInterface;

async function getEnumNames(table: TableName) {
  const enums = await queryInterface.pgListEnums(table);

  return enums.map(enumType => enumType.enum_name).sort();
}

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

    it('backfills an enum type that already exists but has no values yet', async () => {
      const Media = sequelize.define(
        'Media',
        {
          type: DataTypes.ENUM(['image', 'video', 'audio']),
        },
        { tableName: 'regression_empty_enum_media' },
      );

      const enumTypeName = queryInterface.queryGenerator.pgEnumName(Media.table, 'type', {
        noEscape: true,
      });

      await sequelize.queryInterface.dropTable(Media.table, { cascade: true });
      await sequelize.query(`DROP TYPE IF EXISTS "${enumTypeName}"`);
      await sequelize.query(`CREATE TYPE "${enumTypeName}" AS ENUM ()`);

      await Media.sync();

      const enums = await queryInterface.pgListEnums(Media.table);
      const enumRow = enums.find(enumType => enumType.enum_name === enumTypeName);
      expect(enumRow!.enum_value).to.deep.equal(['image', 'video', 'audio']);
    });

    it('drops the enum types of a model along with its table', async () => {
      const Media = sequelize.define(
        'Media',
        {
          type: DataTypes.ENUM(['image', 'video']),
          tags: DataTypes.ARRAY(DataTypes.ENUM(['new', 'old'])),
        },
        { tableName: 'regression_drop_enum_media' },
      );

      await Media.sync({ force: true });
      expect(await getEnumNames(Media.table)).to.deep.equal([
        'enum_regression_drop_enum_media_tags',
        'enum_regression_drop_enum_media_type',
      ]);

      await Media.drop();
      expect(await getEnumNames(Media.table)).to.deep.equal([]);
    });

    it('drops the enum types of a model in a schema with renamed columns', async () => {
      const schema = 'regression_drop_enum_schema';
      await sequelize.createSchema(schema);

      const Media = sequelize.define(
        'Media',
        {
          mediaType: { type: DataTypes.ENUM(['image', 'video']), columnName: 'media_type' },
          mediaTags: {
            type: DataTypes.ARRAY(DataTypes.ENUM(['new', 'old'])),
            columnName: 'media_tags',
          },
        },
        { tableName: 'regression_drop_enum_media', schema },
      );

      await Media.sync({ force: true });
      expect(await getEnumNames(Media.table)).to.deep.equal([
        'enum_regression_drop_enum_media_media_tags',
        'enum_regression_drop_enum_media_media_type',
      ]);

      await Media.drop();
      expect(await getEnumNames(Media.table)).to.deep.equal([]);
    });

    it('recreates the enum types of a model on a forced sync', async () => {
      const tableName = 'regression_force_enum_media';

      const MediaV1 = sequelize.define(
        'MediaV1',
        { type: DataTypes.ENUM(['image', 'video']) },
        { tableName },
      );

      const MediaV2 = sequelize.define(
        'MediaV2',
        { type: DataTypes.ENUM(['audio']) },
        { tableName },
      );

      await MediaV1.sync({ force: true });
      await MediaV2.sync({ force: true });

      const enums = await queryInterface.pgListEnums(MediaV2.table);
      expect(enums).to.have.lengthOf(1);
      expect(enums[0].enum_value).to.deep.equal(['audio']);
    });

    it('drops the enum types of the dropped model when another model uses the same table', async () => {
      const tableName = 'regression_shared_enum_media';
      sequelize.define('MediaV1', { type: DataTypes.ENUM(['image', 'video']) }, { tableName });

      const MediaV2 = sequelize.define(
        'MediaV2',
        { kind: DataTypes.ENUM(['audio']) },
        { tableName },
      );

      await MediaV2.sync({ force: true });
      expect(await getEnumNames(MediaV2.table)).to.deep.equal([
        'enum_regression_shared_enum_media_kind',
      ]);

      await MediaV2.drop();
      expect(await getEnumNames(MediaV2.table)).to.deep.equal([]);
    });
  });
}
