import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from '@sequelize/core';
import { DataTypes, IndexHints, Op, TableHints, or, sql as sqlTag } from '@sequelize/core';
import { _validateIncludedElements } from '@sequelize/core/_non-semver-use-at-your-own-risk_/model-internals.js';
import { buildInvalidOptionReceivedError } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/check.js';
import { expect } from 'chai';
import { beforeAll2, createSequelizeInstance, expectsql, sequelize } from '../../support.js';

const { attribute, col, cast, where, fn, literal } = sqlTag;
const dialectName = sequelize.dialect.name;

describe('QueryGenerator#selectQuery', () => {
  const queryGenerator = sequelize.queryGenerator;

  const vars = beforeAll2(() => {
    interface TUser extends Model<InferAttributes<TUser>, InferCreationAttributes<TUser>> {
      id: CreationOptional<number>;
      username: string;
    }

    const User = sequelize.define<TUser>(
      'User',
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
        },
        username: DataTypes.STRING,
      },
      { timestamps: true },
    );

    interface TProject extends Model<InferAttributes<TProject>, InferCreationAttributes<TProject>> {
      id: CreationOptional<number>;
      duration: bigint;
    }

    const Project = sequelize.define<TProject>(
      'Project',
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
        },
        duration: DataTypes.INTEGER,
      },
      { timestamps: false },
    );

    const ProjectContributor = sequelize.define('ProjectContributor', {}, { timestamps: false });

    // project owners
    User.hasMany(Project, { as: 'projects' });
    Project.belongsTo(User, { as: 'owner' });

    // project contributors
    Project.belongsToMany(User, {
      through: ProjectContributor,
      as: 'contributors',
      inverse: 'contributedProjects',
    });

    return { User, Project, ProjectContributor };
  });

  describe('limit/offset', () => {
    it('supports offset without limit', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          offset: 1,
        },
        User,
      );

      expectsql(sql, {
        sqlite3: 'SELECT `id` FROM `Users` AS `User` ORDER BY `User`.`id` LIMIT -1 OFFSET 1;',
        postgres: 'SELECT "id" FROM "Users" AS "User" ORDER BY "User"."id" OFFSET 1;',
        snowflake: 'SELECT "id" FROM "Users" AS "User" ORDER BY "User"."id" LIMIT NULL OFFSET 1;',
        'mariadb mysql':
          'SELECT `id` FROM `Users` AS `User` ORDER BY `User`.`id` LIMIT 18446744073709551615 OFFSET 1;',
        'db2 ibmi mssql': `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] OFFSET 1 ROWS;`,
        oracle: `SELECT "id" FROM "Users" "User" ORDER BY "User"."id" OFFSET 1 ROWS;`,
      });
    });

    it('support limit without offset', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          limit: 10,
        },
        User,
      );

      expectsql(sql, {
        default: 'SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] LIMIT 10;',
        mssql: `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY;`,
        'db2 ibmi': `SELECT "id" FROM "Users" AS "User" ORDER BY "User"."id" FETCH NEXT 10 ROWS ONLY;`,
        oracle: `SELECT "id" FROM "Users" "User" ORDER BY "User"."id" OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY;`,
      });
    });

    it('supports offset and limit', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          offset: 1,
          limit: 10,
        },
        User,
      );

      expectsql(sql, {
        default: 'SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] LIMIT 10 OFFSET 1;',
        'db2 ibmi mssql': `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] OFFSET 1 ROWS FETCH NEXT 10 ROWS ONLY;`,
        oracle: `SELECT "id" FROM "Users" "User" ORDER BY "User"."id" OFFSET 1 ROWS FETCH NEXT 10 ROWS ONLY;`,
      });
    });

    it('ignores 0 as offset with a limit', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          offset: 0,
          limit: 10,
        },
        User,
      );

      expectsql(sql, {
        default: `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] LIMIT 10;`,
        mssql: `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY;`,
        'db2 ibmi': `SELECT "id" FROM "Users" AS "User" ORDER BY "User"."id" FETCH NEXT 10 ROWS ONLY;`,
        oracle: `SELECT "id" FROM "Users" "User" ORDER BY "User"."id" OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY;`,
      });
    });

    it('ignores 0 as offset without a limit', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          offset: 0,
        },
        User,
      );

      expectsql(sql, {
        default: `SELECT [id] FROM [Users] AS [User];`,
        oracle: `SELECT "id" FROM "Users" "User";`,
      });
    });

    it('support 0 as limit', () => {
      const { User } = vars;

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.table,
            {
              model: User,
              attributes: ['id'],
              limit: 0,
            },
            User,
          ),
        {
          default: `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] LIMIT 0;`,
          mssql: new Error(`LIMIT 0 is not supported by ${dialectName} dialect.`),
          'db2 ibmi': `SELECT "id" FROM "Users" AS "User" ORDER BY "User"."id" FETCH NEXT 0 ROWS ONLY;`,
          oracle: `SELECT "id" FROM "Users" "User" ORDER BY "User"."id";`,
        },
      );
    });

    it('escapes limit', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          // @ts-expect-error -- testing invalid limit
          limit: `';DELETE FROM user`,
        },
        User,
      );

      expectsql(sql, {
        default: `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] LIMIT ''';DELETE FROM user';`,
        mssql: `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] OFFSET 0 ROWS FETCH NEXT N''';DELETE FROM user' ROWS ONLY;`,
        'db2 ibmi': `SELECT "id" FROM "Users" AS "User" ORDER BY "User"."id" FETCH NEXT ''';DELETE FROM user' ROWS ONLY;`,
        'mariadb mysql':
          "SELECT `id` FROM `Users` AS `User` ORDER BY `User`.`id` LIMIT '\\';DELETE FROM user';",
        oracle: `SELECT "id" FROM "Users" "User" ORDER BY "User"."id" OFFSET 0 ROWS FETCH NEXT ''';DELETE FROM user' ROWS ONLY;`,
      });
    });

    it('escapes offset', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          limit: 10,
          // @ts-expect-error -- testing invalid offset
          offset: `';DELETE FROM user`,
        },
        User,
      );

      expectsql(sql, {
        default: `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] LIMIT 10 OFFSET ''';DELETE FROM user';`,
        mssql: `SELECT [id] FROM [Users] AS [User] ORDER BY [User].[id] OFFSET N''';DELETE FROM user' ROWS FETCH NEXT 10 ROWS ONLY;`,
        'db2 ibmi': `SELECT "id" FROM "Users" AS "User" ORDER BY "User"."id" OFFSET ''';DELETE FROM user' ROWS FETCH NEXT 10 ROWS ONLY;`,
        'mariadb mysql':
          "SELECT `id` FROM `Users` AS `User` ORDER BY `User`.`id` LIMIT 10 OFFSET '\\';DELETE FROM user';",
        oracle: `SELECT "id" FROM "Users" "User" ORDER BY "User"."id" OFFSET ''';DELETE FROM user' ROWS FETCH NEXT 10 ROWS ONLY;`,
      });
    });
  });

  it('supports querying for bigint values', () => {
    const { Project } = vars;

    const sql = queryGenerator.selectQuery(
      Project.table,
      {
        model: Project,
        attributes: ['id'],
        where: {
          duration: { [Op.eq]: 9_007_199_254_740_993n },
        },
      },
      Project,
    );

    expectsql(sql, {
      default: `SELECT [id] FROM [Projects] AS [Project] WHERE [Project].[duration] = 9007199254740993;`,
      oracle: `SELECT "id" FROM "Projects" "Project" WHERE "Project"."duration" = 9007199254740993;`,
    });
  });

  it('supports cast in attributes', () => {
    const { User } = vars;

    const sql = queryGenerator.selectQuery(
      User.table,
      {
        model: User,
        attributes: ['id', [cast(col('createdAt'), 'varchar'), 'createdAt']],
      },
      User,
    );

    expectsql(sql, {
      default: `SELECT [id], CAST([createdAt] AS VARCHAR) AS [createdAt] FROM [Users] AS [User];`,
      oracle: `SELECT "id", CAST("createdAt" AS VARCHAR) AS "createdAt" FROM "Users" "User";`,
    });
  });

  it('supports empty where object', () => {
    const { User } = vars;

    const sql = queryGenerator.selectQuery(
      User.table,
      {
        model: User,
        attributes: ['id'],
        where: {},
      },
      User,
    );

    expectsql(sql, {
      default: `SELECT [id] FROM [Users] AS [User];`,
      oracle: `SELECT "id" FROM "Users" "User";`,
    });
  });

  it('supports a table with a schema, without a model', () => {
    expectsql(queryGenerator.selectQuery({ tableName: 'myTable', schema: 'mySchema' }), {
      default: 'SELECT * FROM [mySchema].[myTable];',
      sqlite3: 'SELECT * FROM `mySchema.myTable`;',
    });
  });

  it('does not add HAVING if it is an empty object', () => {
    expectsql(queryGenerator.selectQuery('myTable', { having: {} }), {
      default: 'SELECT * FROM [myTable];',
    });
  });

  it('adds HAVING inside the subquery, using the table alias', () => {
    expectsql(
      queryGenerator.selectQuery('myTable', {
        subQuery: true,
        // @ts-expect-error -- internal option, not part of the public types
        tableAs: 'test',
        having: { creationYear: { [Op.gt]: 2002 } },
      }),
      {
        default:
          'SELECT [test].* FROM (SELECT * FROM [myTable] AS [test] HAVING [test].[creationYear] > 2002) AS [test];',
        oracle:
          'SELECT "test".* FROM (SELECT * FROM "myTable" "test" HAVING "test"."creationYear" > 2002) "test";',
      },
    );
  });

  if (sequelize.dialect.supports.dataTypes.ARRAY) {
    it('escapes strings in array values of attributes without a known type', () => {
      expectsql(
        queryGenerator.selectQuery('myTable', {
          where: { aliases: { [Op.contains]: ["Queen's"] } },
        }),
        {
          default: `SELECT * FROM [myTable] WHERE [myTable].[aliases] @> ARRAY['Queen''s']::VARCHAR(255)[];`,
        },
      );
    });
  }

  it('escapes WHERE clause correctly', () => {
    const { User } = vars;

    const sql = queryGenerator.selectQuery(
      User.table,
      {
        model: User,
        attributes: ['id'],
        where: { username: "foo';DROP TABLE mySchema.myTable;" },
      },
      User,
    );

    expectsql(sql, {
      default: `SELECT [id] FROM [Users] AS [User] WHERE [User].[username] = 'foo'';DROP TABLE mySchema.myTable;';`,
      'mysql mariadb': `SELECT [id] FROM [Users] AS [User] WHERE [User].[username] = 'foo\\';DROP TABLE mySchema.myTable;';`,
      mssql: `SELECT [id] FROM [Users] AS [User] WHERE [User].[username] = N'foo'';DROP TABLE mySchema.myTable;';`,
      oracle: `SELECT "id" FROM "Users" "User" WHERE "User"."username" = 'foo'';DROP TABLE mySchema.myTable;';`,
    });
  });

  if (
    sequelize.dialect.supports.jsonOperations &&
    sequelize.dialect.supports.jsonExtraction.quoted
  ) {
    it('accepts json paths in attributes', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: [[attribute('data.email'), 'email']],
        },
        User,
      );

      expectsql(sql, {
        postgres: `SELECT "data"->'email' AS "email" FROM "Users" AS "User";`,
        mariadb: `SELECT json_compact(json_extract(\`data\`,'$.email')) AS \`email\` FROM \`Users\` AS \`User\`;`,
        'sqlite3 mysql': `SELECT json_extract([data],'$.email') AS [email] FROM [Users] AS [User];`,
        oracle: `SELECT json_value("data",'$.email') AS "email" FROM "Users" "User";`,
      });
    });
  }

  describe('include with a required nested include and a limit', () => {
    it('includes the required nested include in the subquery join condition', () => {
      const localSequelize = createSequelizeInstance();
      const Comment = localSequelize.define(
        'SelectComment',
        { id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true } },
        { timestamps: false },
      );
      const Post = localSequelize.define(
        'SelectPost',
        { id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true } },
        { timestamps: false },
      );
      const Footnote = localSequelize.define(
        'SelectFootnote',
        { id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true } },
        { timestamps: false },
      );

      Comment.belongsTo(Post, { as: 'post', foreignKey: 'postId' });
      Post.hasMany(Footnote, { as: 'footnotes', foreignKey: 'postId' });

      const options = _validateIncludedElements({
        model: Comment,
        attributes: ['id'],
        limit: 5,
        include: [
          {
            association: Comment.associations.post,
            required: false,
            include: [{ association: Post.associations.footnotes, required: true }],
          },
        ],
      });

      const sql = localSequelize.queryGenerator.selectQuery(Comment.table, options, Comment);

      expectsql(sql, {
        default:
          'SELECT [SelectComment].*, [post->footnotes].[id] AS [post.footnotes.id], [post->footnotes].[postId] AS [post.footnotes.postId] FROM (SELECT [SelectComment].[id], [post].[id] AS [post.id] FROM [SelectComments] AS [SelectComment] LEFT OUTER JOIN [SelectPosts] AS [post] ON [SelectComment].[postId] = [post].[id] AND ( SELECT MAX(1) FROM [SelectFootnotes] AS [post->footnotes] WHERE [post->footnotes].[postId] = [post].[id] ) IS NOT NULL ORDER BY [SelectComment].[id] LIMIT 5) AS [SelectComment] LEFT OUTER JOIN [SelectFootnotes] AS [post->footnotes] ON [post.id] = [post->footnotes].[postId];',
        mssql:
          'SELECT [SelectComment].*, [post->footnotes].[id] AS [post.footnotes.id], [post->footnotes].[postId] AS [post.footnotes.postId] FROM (SELECT [SelectComment].[id], [post].[id] AS [post.id] FROM [SelectComments] AS [SelectComment] LEFT OUTER JOIN [SelectPosts] AS [post] ON [SelectComment].[postId] = [post].[id] AND ( SELECT MAX(1) FROM [SelectFootnotes] AS [post->footnotes] WHERE [post->footnotes].[postId] = [post].[id] ) IS NOT NULL ORDER BY [SelectComment].[id] OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY) AS [SelectComment] LEFT OUTER JOIN [SelectFootnotes] AS [post->footnotes] ON [post.id] = [post->footnotes].[postId];',
        'db2 ibmi':
          'SELECT "SelectComment".*, "post->footnotes"."id" AS "post.footnotes.id", "post->footnotes"."postId" AS "post.footnotes.postId" FROM (SELECT "SelectComment"."id", "post"."id" AS "post.id" FROM "SelectComments" AS "SelectComment" LEFT OUTER JOIN "SelectPosts" AS "post" ON "SelectComment"."postId" = "post"."id" AND ( SELECT MAX(1) FROM "SelectFootnotes" AS "post->footnotes" WHERE "post->footnotes"."postId" = "post"."id" ) IS NOT NULL ORDER BY "SelectComment"."id" FETCH NEXT 5 ROWS ONLY) AS "SelectComment" LEFT OUTER JOIN "SelectFootnotes" AS "post->footnotes" ON "post.id" = "post->footnotes"."postId";',
        oracle:
          'SELECT "SelectComment".*, "post->footnotes"."id" AS "post.footnotes.id", "post->footnotes"."postId" AS "post.footnotes.postId" FROM (SELECT "SelectComment"."id", "post"."id" AS "post.id" FROM "SelectComments"  "SelectComment" LEFT OUTER JOIN "SelectPosts"  "post" ON "SelectComment"."postId" = "post"."id" AND ( SELECT MAX(1) FROM "SelectFootnotes"  "post->footnotes" WHERE "post->footnotes"."postId" = "post"."id" ) IS NOT NULL ORDER BY "SelectComment"."id" OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY)  "SelectComment" LEFT OUTER JOIN "SelectFootnotes"  "post->footnotes" ON "post.id" = "post->footnotes"."postId";',
      });
    });

    it('orders by the effective optional parent value in subquery and outer query', () => {
      const localSequelize = createSequelizeInstance();
      const Comment = localSequelize.define(
        'OrderComment',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          name: DataTypes.STRING,
          postId: DataTypes.INTEGER,
        },
        { timestamps: false },
      );
      const Post = localSequelize.define(
        'OrderPost',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Footnote = localSequelize.define(
        'OrderFootnote',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          postId: DataTypes.INTEGER,
        },
        { timestamps: false },
      );

      Comment.belongsTo(Post, { as: 'post', foreignKey: 'postId' });
      Post.hasMany(Footnote, { as: 'footnotes', foreignKey: 'postId' });

      const options = _validateIncludedElements({
        model: Comment,
        attributes: ['id'],
        limit: 1,
        order: [
          ['post', 'name', 'ASC'],
          ['name', 'ASC'],
        ],
        include: [
          {
            association: Comment.associations.post,
            required: false,
            include: [{ association: Post.associations.footnotes, required: true }],
          },
        ],
      });

      const sql = localSequelize.queryGenerator.selectQuery(Comment.table, options, Comment);

      expectsql(sql, {
        default:
          'SELECT [OrderComment].*, [post->footnotes].[id] AS [post.footnotes.id], [post->footnotes].[postId] AS [post.footnotes.postId] FROM (SELECT [OrderComment].[id], [post].[id] AS [post.id], [post].[name] AS [post.name] FROM [OrderComments] AS [OrderComment] LEFT OUTER JOIN [OrderPosts] AS [post] ON [OrderComment].[postId] = [post].[id] AND ( SELECT MAX(1) FROM [OrderFootnotes] AS [post->footnotes] WHERE [post->footnotes].[postId] = [post].[id] ) IS NOT NULL ORDER BY [post].[name] ASC, [OrderComment].[name] ASC LIMIT 1) AS [OrderComment] LEFT OUTER JOIN [OrderFootnotes] AS [post->footnotes] ON [post.id] = [post->footnotes].[postId] ORDER BY [post.name] ASC, [OrderComment].[name] ASC;',
        mssql:
          'SELECT [OrderComment].*, [post->footnotes].[id] AS [post.footnotes.id], [post->footnotes].[postId] AS [post.footnotes.postId] FROM (SELECT [OrderComment].[id], [post].[id] AS [post.id], [post].[name] AS [post.name] FROM [OrderComments] AS [OrderComment] LEFT OUTER JOIN [OrderPosts] AS [post] ON [OrderComment].[postId] = [post].[id] AND ( SELECT MAX(1) FROM [OrderFootnotes] AS [post->footnotes] WHERE [post->footnotes].[postId] = [post].[id] ) IS NOT NULL ORDER BY [post].[name] ASC, [OrderComment].[name] ASC OFFSET 0 ROWS FETCH NEXT 1 ROWS ONLY) AS [OrderComment] LEFT OUTER JOIN [OrderFootnotes] AS [post->footnotes] ON [post.id] = [post->footnotes].[postId] ORDER BY [post.name] ASC, [OrderComment].[name] ASC;',
        'db2 ibmi':
          'SELECT "OrderComment".*, "post->footnotes"."id" AS "post.footnotes.id", "post->footnotes"."postId" AS "post.footnotes.postId" FROM (SELECT "OrderComment"."id", "post"."id" AS "post.id", "post"."name" AS "post.name" FROM "OrderComments" AS "OrderComment" LEFT OUTER JOIN "OrderPosts" AS "post" ON "OrderComment"."postId" = "post"."id" AND ( SELECT MAX(1) FROM "OrderFootnotes" AS "post->footnotes" WHERE "post->footnotes"."postId" = "post"."id" ) IS NOT NULL ORDER BY "post"."name" ASC, "OrderComment"."name" ASC FETCH NEXT 1 ROWS ONLY) AS "OrderComment" LEFT OUTER JOIN "OrderFootnotes" AS "post->footnotes" ON "post.id" = "post->footnotes"."postId" ORDER BY "post.name" ASC, "OrderComment"."name" ASC;',
        oracle:
          'SELECT "OrderComment".*, "post->footnotes"."id" AS "post.footnotes.id", "post->footnotes"."postId" AS "post.footnotes.postId" FROM (SELECT "OrderComment"."id", "post"."id" AS "post.id", "post"."name" AS "post.name" FROM "OrderComments"  "OrderComment" LEFT OUTER JOIN "OrderPosts"  "post" ON "OrderComment"."postId" = "post"."id" AND ( SELECT MAX(1) FROM "OrderFootnotes"  "post->footnotes" WHERE "post->footnotes"."postId" = "post"."id" ) IS NOT NULL ORDER BY "post"."name" ASC, "OrderComment"."name" ASC OFFSET 0 ROWS FETCH NEXT 1 ROWS ONLY)  "OrderComment" LEFT OUTER JOIN "OrderFootnotes"  "post->footnotes" ON "post.id" = "post->footnotes"."postId" ORDER BY "post.name" ASC, "OrderComment"."name" ASC;',
      });
    });

    it('joins a hasOne with a custom sourceKey inside the subquery when the sourceKey is not selected', () => {
      const localSequelize = createSequelizeInstance();
      const Parent = localSequelize.define(
        'SourceKeyParent',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          code: { type: DataTypes.STRING, unique: true },
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Child = localSequelize.define(
        'SourceKeyChild',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          parentCode: DataTypes.STRING,
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );
      const Leaf = localSequelize.define(
        'SourceKeyLeaf',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          childId: DataTypes.INTEGER,
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );

      Parent.hasOne(Child, { as: 'child', foreignKey: 'parentCode', sourceKey: 'code' });
      Child.hasMany(Leaf, { as: 'leaves', foreignKey: 'childId' });

      const options = _validateIncludedElements({
        model: Parent,
        attributes: ['name'],
        limit: 3,
        order: ['id'],
        include: [
          {
            association: Parent.associations.child,
            required: false,
            include: [{ association: Child.associations.leaves, required: true }],
          },
        ],
      });

      const sql = localSequelize.queryGenerator.selectQuery(Parent.table, options, Parent);

      expectsql(sql, {
        default:
          'SELECT [SourceKeyParent].*, [child->leaves].[id] AS [child.leaves.id], [child->leaves].[childId] AS [child.leaves.childId], [child->leaves].[name] AS [child.leaves.name] FROM (SELECT [SourceKeyParent].[name], [SourceKeyParent].[id], [child].[id] AS [child.id], [child].[parentCode] AS [child.parentCode], [child].[name] AS [child.name] FROM [SourceKeyParents] AS [SourceKeyParent] LEFT OUTER JOIN [SourceKeyChildren] AS [child] ON [SourceKeyParent].[code] = [child].[parentCode] AND ( SELECT MAX(1) FROM [SourceKeyLeafs] AS [child->leaves] WHERE [child->leaves].[childId] = [child].[id] ) IS NOT NULL ORDER BY [SourceKeyParent].[id] LIMIT 3) AS [SourceKeyParent] LEFT OUTER JOIN [SourceKeyLeafs] AS [child->leaves] ON [child.id] = [child->leaves].[childId] ORDER BY [SourceKeyParent].[id];',
        mssql:
          'SELECT [SourceKeyParent].*, [child->leaves].[id] AS [child.leaves.id], [child->leaves].[childId] AS [child.leaves.childId], [child->leaves].[name] AS [child.leaves.name] FROM (SELECT [SourceKeyParent].[name], [SourceKeyParent].[id], [child].[id] AS [child.id], [child].[parentCode] AS [child.parentCode], [child].[name] AS [child.name] FROM [SourceKeyParents] AS [SourceKeyParent] LEFT OUTER JOIN [SourceKeyChildren] AS [child] ON [SourceKeyParent].[code] = [child].[parentCode] AND ( SELECT MAX(1) FROM [SourceKeyLeafs] AS [child->leaves] WHERE [child->leaves].[childId] = [child].[id] ) IS NOT NULL ORDER BY [SourceKeyParent].[id] OFFSET 0 ROWS FETCH NEXT 3 ROWS ONLY) AS [SourceKeyParent] LEFT OUTER JOIN [SourceKeyLeafs] AS [child->leaves] ON [child.id] = [child->leaves].[childId] ORDER BY [SourceKeyParent].[id];',
        'db2 ibmi':
          'SELECT "SourceKeyParent".*, "child->leaves"."id" AS "child.leaves.id", "child->leaves"."childId" AS "child.leaves.childId", "child->leaves"."name" AS "child.leaves.name" FROM (SELECT "SourceKeyParent"."name", "SourceKeyParent"."id", "child"."id" AS "child.id", "child"."parentCode" AS "child.parentCode", "child"."name" AS "child.name" FROM "SourceKeyParents" AS "SourceKeyParent" LEFT OUTER JOIN "SourceKeyChildren" AS "child" ON "SourceKeyParent"."code" = "child"."parentCode" AND ( SELECT MAX(1) FROM "SourceKeyLeafs" AS "child->leaves" WHERE "child->leaves"."childId" = "child"."id" ) IS NOT NULL ORDER BY "SourceKeyParent"."id" FETCH NEXT 3 ROWS ONLY) AS "SourceKeyParent" LEFT OUTER JOIN "SourceKeyLeafs" AS "child->leaves" ON "child.id" = "child->leaves"."childId" ORDER BY "SourceKeyParent"."id";',
        oracle:
          'SELECT "SourceKeyParent".*, "child->leaves"."id" AS "child.leaves.id", "child->leaves"."childId" AS "child.leaves.childId", "child->leaves"."name" AS "child.leaves.name" FROM (SELECT "SourceKeyParent"."name", "SourceKeyParent"."id", "child"."id" AS "child.id", "child"."parentCode" AS "child.parentCode", "child"."name" AS "child.name" FROM "SourceKeyParents"  "SourceKeyParent" LEFT OUTER JOIN "SourceKeyChildren"  "child" ON "SourceKeyParent"."code" = "child"."parentCode" AND ( SELECT MAX(1) FROM "SourceKeyLeafs"  "child->leaves" WHERE "child->leaves"."childId" = "child"."id" ) IS NOT NULL ORDER BY "SourceKeyParent"."id" OFFSET 0 ROWS FETCH NEXT 3 ROWS ONLY)  "SourceKeyParent" LEFT OUTER JOIN "SourceKeyLeafs"  "child->leaves" ON "child.id" = "child->leaves"."childId" ORDER BY "SourceKeyParent"."id";',
      });
    });
  });

  describe('replacements', () => {
    it('parses named replacements in literals', () => {
      const { User } = vars;

      // The goal of this test is to test that :replacements are parsed in literals in as many places as possible

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: [[fn('uppercase', literal(':attr')), 'id'], literal(':attr2')],
          where: {
            username: or(
              { [Op.eq]: literal(':data') },
              where(fn('uppercase', cast(literal(':data'), 'string')), Op.eq, literal(':data')),
            ),
          },
          having: {
            username: {
              [Op.eq]: literal(':data'),
            },
          },
          order: literal(':order'),
          limit: literal(':limit'),
          offset: literal(':offset'),
          group: literal(':group'),
          replacements: {
            attr: 'id',
            attr2: 'id2',
            data: 'repl1',
            order: 'repl2',
            limit: 'repl3',
            offset: 'repl4',
            group: 'the group',
          },
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT uppercase('id') AS [id], 'id2'
          FROM [Users] AS [User]
          WHERE [User].[username] = 'repl1' OR [User].[username] = (uppercase(CAST('repl1' AS STRING)) = 'repl1')
          GROUP BY 'the group'
          HAVING [User].[username] = 'repl1'
          ORDER BY 'repl2'
          LIMIT 'repl3'
          OFFSET 'repl4';
        `,
        mssql: `
          SELECT uppercase(N'id') AS [id], N'id2'
          FROM [Users] AS [User]
          WHERE [User].[username] = N'repl1' OR [User].[username] = (uppercase(CAST(N'repl1' AS STRING)) = N'repl1')
          GROUP BY N'the group'
          HAVING [User].[username] = N'repl1'
          ORDER BY N'repl2'
          OFFSET N'repl4' ROWS
          FETCH NEXT N'repl3' ROWS ONLY;
        `,
        'db2 ibmi': `
          SELECT uppercase('id') AS "id", 'id2'
          FROM "Users" AS "User"
          WHERE "User"."username" = 'repl1' OR "User"."username" = (uppercase(CAST('repl1' AS STRING)) = 'repl1')
          GROUP BY 'the group'
          HAVING "User"."username" = 'repl1'
          ORDER BY 'repl2'
          OFFSET 'repl4' ROWS
          FETCH NEXT 'repl3' ROWS ONLY;
        `,
        oracle: `
          SELECT uppercase('id') AS "id", 'id2'
          FROM "Users" "User"
          WHERE "User"."username" = 'repl1' OR "User"."username" = (uppercase(CAST('repl1' AS STRING)) = 'repl1')
          GROUP BY 'the group'
          HAVING "User"."username" = 'repl1' 
          ORDER BY 'repl2' 
          OFFSET 'repl4' ROWS
          FETCH NEXT 'repl3' ROWS ONLY;
        `,
      });
    });

    // see the unit tests of 'injectReplacements' for more
    it('does not parse replacements in strings in literals', () => {
      const { User } = vars;

      // The goal of this test is to test that :replacements are parsed in literals in as many places as possible

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: [literal('id')],
          where: literal(`id = ':id'`),
          replacements: {
            id: 1,
          },
        },
        User,
      );

      expectsql(sql, {
        default: `SELECT id FROM [Users] AS [User] WHERE id = ':id';`,
        oracle: `SELECT id FROM "Users" "User" WHERE id = ':id';`,
      });
    });

    it('parses named replacements in literals in includes', () => {
      const { User, Project } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            include: [
              {
                association: User.associations.projects,
                attributes: [['id', 'id'], literal(':data'), [literal(':data'), 'id2']],
                on: literal(':on'),
                where: literal(':where'),
                include: [
                  {
                    association: Project.associations.owner,
                    attributes: [literal(':data2')],
                  },
                ],
              },
            ],
          }).include,
          replacements: {
            data: 'repl1',
            data2: 'repl2',
            on: 'on',
            where: 'where',
          },
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT
            [User].[id],
            [projects].[id] AS [projects.id],
            'repl1',
            'repl1' AS [projects.id2],
            [projects->owner].[id] AS [projects.owner.id],
            'repl2'
          FROM [Users] AS [User]
          INNER JOIN [Projects] AS [projects]
            ON 'on' AND 'where'
          LEFT OUTER JOIN [Users] AS [projects->owner]
            ON [projects].[ownerId] = [projects->owner].[id];
        `,
        mssql: `
          SELECT
            [User].[id],
            [projects].[id] AS [projects.id],
            N'repl1',
            N'repl1' AS [projects.id2],
            [projects->owner].[id] AS [projects.owner.id],
            N'repl2'
          FROM [Users] AS [User]
          INNER JOIN [Projects] AS [projects]
            ON N'on' AND N'where'
          LEFT OUTER JOIN [Users] AS [projects->owner]
            ON [projects].[ownerId] = [projects->owner].[id];
        `,
        ibmi: `
          SELECT
            "User"."id",
            "projects"."id" AS "projects.id",
            'repl1',
            'repl1' AS "projects.id2",
            "projects->owner"."id" AS "projects.owner.id",
            'repl2'
          FROM "Users" AS "User"
          INNER JOIN "Projects" AS "projects"
            ON 'on' AND 'where'
          LEFT OUTER JOIN "Users" AS "projects->owner"
            ON "projects"."ownerId" = "projects->owner"."id"
        `,
        oracle: `
          SELECT
          "User"."id",
          "projects"."id" AS "projects.id",
          'repl1', 'repl1' AS "projects.id2",
          "projects->owner"."id" AS "projects.owner.id",
          'repl2'
          FROM "Users" "User"
          INNER JOIN "Projects" "projects"
            ON 'on' AND 'where' 
          LEFT OUTER JOIN "Users" "projects->owner"
            ON "projects"."ownerId" = "projects->owner"."id";
        `,
      });
    });

    it('keeps Op.or conditions of belongsToMany includes grouped', () => {
      const { Project } = vars;

      const sql = queryGenerator.selectQuery(
        Project.table,
        {
          model: Project,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: Project,
            include: [
              {
                attributes: ['id'],
                association: Project.associations.contributors,
                where: { [Op.or]: [{ id: 1 }, { id: 2 }] },
                through: {
                  attributes: [],
                  where: { [Op.or]: [{ userId: 3 }, { projectId: 4 }] },
                },
              },
            ],
          }).include,
        },
        Project,
      );

      expectsql(sql, {
        default: `
          SELECT
            [Project].[id],
            [contributors].[id] AS [contributors.id]
          FROM [Projects] AS [Project]
          INNER JOIN (
            [ProjectContributors] AS [contributors->ProjectContributor]
            INNER JOIN [Users] AS [contributors]
            ON [contributors].[id] = [contributors->ProjectContributor].[userId]
            AND ([contributors->ProjectContributor].[userId] = 3 OR [contributors->ProjectContributor].[projectId] = 4)
          )
          ON [Project].[id] = [contributors->ProjectContributor].[projectId]
          AND ([contributors].[id] = 1 OR [contributors].[id] = 2);
        `,
        oracle: `
          SELECT
            "Project"."id",
            "contributors"."id" AS "contributors.id"
          FROM "Projects" "Project"
          INNER JOIN (
            "ProjectContributors" "contributors->ProjectContributor"
            INNER JOIN "Users" "contributors"
            ON "contributors"."id" = "contributors->ProjectContributor"."userId"
            AND ("contributors->ProjectContributor"."userId" = 3 OR "contributors->ProjectContributor"."projectId" = 4)
          )
          ON "Project"."id" = "contributors->ProjectContributor"."projectId"
          AND ("contributors"."id" = 1 OR "contributors"."id" = 2);
        `,
      });
    });

    it('keeps multiline literal conditions of belongsToMany includes grouped', () => {
      const { Project } = vars;

      const sql = queryGenerator.selectQuery(
        Project.table,
        {
          model: Project,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: Project,
            include: [
              {
                attributes: ['id'],
                association: Project.associations.contributors,
                where: literal('a = 1\nOR b = 2'),
                through: {
                  attributes: [],
                  where: literal('c = 3\n\tOR d = 4'),
                },
              },
            ],
          }).include,
        },
        Project,
      );

      expectsql(sql, {
        default: `
          SELECT
            [Project].[id],
            [contributors].[id] AS [contributors.id]
          FROM [Projects] AS [Project]
          INNER JOIN (
            [ProjectContributors] AS [contributors->ProjectContributor]
            INNER JOIN [Users] AS [contributors]
            ON [contributors].[id] = [contributors->ProjectContributor].[userId]
            AND (c = 3 OR d = 4)
          )
          ON [Project].[id] = [contributors->ProjectContributor].[projectId]
          AND (a = 1 OR b = 2);
        `,
        oracle: `
          SELECT
            "Project"."id",
            "contributors"."id" AS "contributors.id"
          FROM "Projects" "Project"
          INNER JOIN (
            "ProjectContributors" "contributors->ProjectContributor"
            INNER JOIN "Users" "contributors"
            ON "contributors"."id" = "contributors->ProjectContributor"."userId"
            AND (c = 3 OR d = 4)
          )
          ON "Project"."id" = "contributors->ProjectContributor"."projectId"
          AND (a = 1 OR b = 2);
        `,
      });
    });

    it(`parses named replacements in belongsToMany includes' through tables`, () => {
      const { Project } = vars;

      const sql = queryGenerator.selectQuery(
        Project.table,
        {
          model: Project,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: Project,
            include: [
              {
                attributes: ['id'],
                association: Project.associations.contributors,
                through: {
                  where: literal(':where'),
                },
              },
            ],
          }).include,
          replacements: {
            where: 'where',
          },
        },
        Project,
      );

      expectsql(sql, {
        default: `
          SELECT
            [Project].[id],
            [contributors].[id] AS [contributors.id],
            [contributors->ProjectContributor].[userId] AS [contributors.ProjectContributor.userId],
            [contributors->ProjectContributor].[projectId] AS [contributors.ProjectContributor.projectId]
          FROM [Projects] AS [Project]
          LEFT OUTER JOIN (
            [ProjectContributors] AS [contributors->ProjectContributor]
            INNER JOIN [Users] AS [contributors]
            ON [contributors].[id] = [contributors->ProjectContributor].[userId]
            AND 'where'
          )
          ON [Project].[id] = [contributors->ProjectContributor].[projectId];
        `,
        mssql: `
          SELECT
            [Project].[id],
            [contributors].[id] AS [contributors.id],
            [contributors->ProjectContributor].[userId] AS [contributors.ProjectContributor.userId],
            [contributors->ProjectContributor].[projectId] AS [contributors.ProjectContributor.projectId]
          FROM [Projects] AS [Project]
          LEFT OUTER JOIN (
            [ProjectContributors] AS [contributors->ProjectContributor]
            INNER JOIN [Users] AS [contributors]
            ON [contributors].[id] = [contributors->ProjectContributor].[userId]
            AND N'where'
          )
          ON [Project].[id] = [contributors->ProjectContributor].[projectId];
        `,
        oracle: `
          SELECT
            "Project"."id",
            "contributors"."id" AS "contributors.id",
            "contributors->ProjectContributor"."userId" AS "contributors.ProjectContributor.userId",
            "contributors->ProjectContributor"."projectId" AS "contributors.ProjectContributor.projectId"
            FROM "Projects" "Project"
            LEFT OUTER JOIN (
              "ProjectContributors" "contributors->ProjectContributor"
              INNER JOIN "Users" "contributors"
              ON "contributors"."id" = "contributors->ProjectContributor"."userId"
              AND 'where'
            )
          ON "Project"."id" = "contributors->ProjectContributor"."projectId";
        `,
      });
    });

    it('parses named replacements in literals in includes (subQuery)', () => {
      const { User, Project } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            include: [
              {
                association: User.associations.projects,
                attributes: [['id', 'id'], literal(':data'), [literal(':data'), 'id2']],
                on: literal(':on'),
                where: literal(':where'),
                include: [
                  {
                    association: Project.associations.owner,
                    attributes: [literal(':data2')],
                  },
                ],
              },
            ],
          }).include,
          limit: literal(':limit'),
          offset: literal(':offset'),
          order: literal(':order'),
          subQuery: true,
          replacements: {
            data: 'repl1',
            data2: 'repl2',
            on: 'on',
            where: 'where',
            limit: 'limit',
            offset: 'offset',
            order: 'order',
          },
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT
            [User].*,
            [projects].[id] AS [projects.id],
            'repl1',
            'repl1' AS [projects.id2],
            [projects->owner].[id] AS [projects.owner.id],
            'repl2'
          FROM (
            SELECT [User].[id]
            FROM [Users] AS [User]
            ORDER BY 'order'
            LIMIT 'limit'
            OFFSET 'offset'
          ) AS [User]
          INNER JOIN [Projects] AS [projects]
            ON 'on' AND 'where'
          LEFT OUTER JOIN [Users] AS [projects->owner]
            ON [projects].[ownerId] = [projects->owner].[id]
          ORDER BY 'order';
        `,
        mssql: `
          SELECT
            [User].*,
            [projects].[id] AS [projects.id],
            N'repl1',
            N'repl1' AS [projects.id2],
            [projects->owner].[id] AS [projects.owner.id],
            N'repl2'
          FROM (
            SELECT [User].[id]
            FROM [Users] AS [User]
            ORDER BY N'order'
            OFFSET N'offset' ROWS
            FETCH NEXT N'limit' ROWS ONLY
          ) AS [User]
          INNER JOIN [Projects] AS [projects]
            ON N'on' AND N'where'
          LEFT OUTER JOIN [Users] AS [projects->owner]
            ON [projects].[ownerId] = [projects->owner].[id]
          ORDER BY N'order';
        `,
        db2: `
          SELECT
            "User".*,
            "projects"."id" AS "projects.id",
            'repl1',
            'repl1' AS "projects.id2",
            "projects->owner"."id" AS "projects.owner.id",
            'repl2' FROM (
              SELECT "User"."id"
              FROM "Users" AS "User"
              ORDER BY 'order'
              OFFSET 'offset' ROWS
              FETCH NEXT 'limit' ROWS ONLY
            ) AS "User"
            INNER JOIN "Projects" AS "projects"
              ON 'on' AND 'where'
            LEFT OUTER JOIN "Users" AS "projects->owner"
              ON "projects"."ownerId" = "projects->owner"."id"
            ORDER BY 'order';
        `,
        ibmi: `
          SELECT
            "User".*,
            "projects"."id" AS "projects.id",
            'repl1',
            'repl1' AS "projects.id2",
            "projects->owner"."id" AS "projects.owner.id",
            'repl2' FROM (
              SELECT "User"."id"
              FROM "Users" AS "User"
              ORDER BY 'order'
              OFFSET 'offset' ROWS
              FETCH NEXT 'limit' ROWS ONLY
            ) AS "User"
            INNER JOIN "Projects" AS "projects"
              ON 'on' AND 'where'
            LEFT OUTER JOIN "Users" AS "projects->owner"
              ON "projects"."ownerId" = "projects->owner"."id"
            ORDER BY 'order'
        `,
        oracle: `
        SELECT
          "User".*,
          "projects"."id" AS "projects.id",
          'repl1',
          'repl1' AS "projects.id2",
          "projects->owner"."id" AS "projects.owner.id",
          'repl2' FROM (
            SELECT "User"."id"
            FROM "Users" "User"
            ORDER BY 'order'
            OFFSET 'offset' ROWS
            FETCH NEXT 'limit' ROWS ONLY
          ) "User"
          INNER JOIN "Projects" "projects" 
            ON 'on' AND 'where'
          LEFT OUTER JOIN "Users" "projects->owner"
            ON "projects"."ownerId" = "projects->owner"."id"
          ORDER BY 'order';
        `,
      });
    });

    it('rejects positional replacements, because their execution order is hard to determine', () => {
      const { User } = vars;

      expect(() =>
        queryGenerator.selectQuery(
          User.table,
          {
            model: User,
            where: {
              username: {
                [Op.eq]: literal('?'),
              },
            },
            replacements: ['repl1', 'repl2', 'repl3'],
          },
          User,
        ),
      ).to.throwWithCause(`The following literal includes positional replacements (?).
Only named replacements (:name) are allowed in literal() because we cannot guarantee the order in which they will be evaluated:
➜ literal("?")`);
    });

    it(`always escapes the attribute if it's provided as a string`, () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: [
            // these used to have special escaping logic, now they're always escaped like any other strings. col, fn, and literal can be used for advanced logic.
            ['count(*)', 'count'],
            // @ts-expect-error -- test against a vulnerability CVE-2023-22578
            '.*',
            // @ts-expect-error -- test against a vulnerability CVE-2023-22578
            '*',
            [literal('count(*)'), 'literal_count'],
            [fn('count', '*'), 'fn_count_str'],
            [fn('count', col('*')), 'fn_count_col'],
            [fn('count', literal('*')), 'fn_count_lit'],
            [col('a.b'), 'col_a_b'],
            [col('a.*'), 'col_a_all'],
            [col('*'), 'col_all'],
          ],
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT
            [count(*)] AS [count],
            [.*],
            [*],
            count(*) AS [literal_count],
            count('*') AS [fn_count_str],
            count(*) AS [fn_count_col],
            count(*) AS [fn_count_lit],
            [a].[b] AS [col_a_b],
            [a].* AS [col_a_all],
            * AS [col_all]
          FROM [Users] AS [User];`,
        mssql: `
          SELECT
            [count(*)] AS [count],
            [.*],
            [*],
            count(*) AS [literal_count],
            count(N'*') AS [fn_count_str],
            count(*) AS [fn_count_col],
            count(*) AS [fn_count_lit],
            [a].[b] AS [col_a_b],
            [a].* AS [col_a_all],
            * AS [col_all]
          FROM [Users] AS [User];`,
        oracle: `
        SELECT 
          "count(*)" AS "count",
          ".*",
          "*", 
          count(*) AS "literal_count",
          count('*') AS "fn_count_str",
          count(*) AS "fn_count_col",
          count(*) AS "fn_count_lit", 
          "a"."b" AS "col_a_b", 
          "a".* AS "col_a_all",
          * AS "col_all"
          FROM "Users" "User";
        `,
      });
    });

    it('supports a "having" option', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: [literal('*'), [fn('YEAR', col('createdAt')), 'creationYear']],
          group: ['creationYear', 'title'],
          having: { creationYear: { [Op.gt]: 2002 } },
        },
        User,
      );

      expectsql(sql, {
        default: `SELECT *, YEAR([createdAt]) AS [creationYear] FROM [Users] AS [User] GROUP BY [creationYear], [title] HAVING [User].[creationYear] > 2002;`,
        oracle: `SELECT *, YEAR("createdAt") AS "creationYear" FROM "Users" "User" GROUP BY "creationYear", "title" HAVING "User"."creationYear" > 2002;`,
      });
    });
  });

  describe('include with a globally set schema', () => {
    const schemaVars = beforeAll2(() => {
      const schemaSequelize = createSequelizeInstance({ schema: 'mySchema' });

      interface TUser extends Model<InferAttributes<TUser>, InferCreationAttributes<TUser>> {
        id: CreationOptional<number>;
        uuid: string;
      }

      const User = schemaSequelize.define<TUser>(
        'User',
        {
          id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
          },
          uuid: {
            type: DataTypes.STRING,
            unique: true,
          },
        },
        { timestamps: false },
      );

      interface TProject extends Model<
        InferAttributes<TProject>,
        InferCreationAttributes<TProject>
      > {
        id: CreationOptional<number>;
      }

      const Project = schemaSequelize.define<TProject>(
        'Project',
        {
          id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      interface TTag extends Model<InferAttributes<TTag>, InferCreationAttributes<TTag>> {
        id: CreationOptional<number>;
      }

      const Tag = schemaSequelize.define<TTag>(
        'Tag',
        {
          id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
          },
        },
        { timestamps: false },
      );

      User.hasMany(Project, { as: 'projects' });
      Project.belongsTo(User, { as: 'owner' });
      User.belongsToMany(Tag, { through: 'UserTags', as: 'tags' });
      User.belongsToMany(Tag, {
        through: 'UserUuidTags',
        as: 'uuidTags',
        sourceKey: 'uuid',
        inverse: { as: 'uuidUsers' },
      });
      Project.belongsToMany(Tag, { through: 'ProjectTags', as: 'tags' });
      User.belongsTo(Project, { as: 'mainProject' });

      return { schemaQueryGenerator: schemaSequelize.queryGenerator, User, Project, Tag };
    });

    it('does not schema-qualify the table alias in the generated JOIN condition', () => {
      const { schemaQueryGenerator, User } = schemaVars;

      const sql = schemaQueryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            include: [{ association: User.associations.projects, attributes: ['id'] }],
          }).include,
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT [User].[id], [projects].[id] AS [projects.id]
          FROM [mySchema].[Users] AS [User]
          LEFT OUTER JOIN [mySchema].[Projects] AS [projects]
            ON [User].[id] = [projects].[userId];
        `,
        sqlite3: `
          SELECT \`User\`.\`id\`, \`projects\`.\`id\` AS \`projects.id\`
          FROM \`mySchema.Users\` AS \`User\`
          LEFT OUTER JOIN \`mySchema.Projects\` AS \`projects\`
            ON \`User\`.\`id\` = \`projects\`.\`userId\`;
        `,
        oracle: `
          SELECT "User"."id", "projects"."id" AS "projects.id"
          FROM "mySchema"."Users" "User"
          LEFT OUTER JOIN "mySchema"."Projects" "projects"
            ON "User"."id" = "projects"."userId";
        `,
      });
    });

    it('does not schema-qualify nested table aliases in the generated JOIN condition', () => {
      const { schemaQueryGenerator, User, Project } = schemaVars;

      const sql = schemaQueryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            include: [
              {
                association: User.associations.projects,
                attributes: ['id'],
                include: [
                  {
                    association: Project.associations.owner,
                    attributes: ['id'],
                    include: [{ association: User.associations.projects, attributes: ['id'] }],
                  },
                ],
              },
            ],
          }).include,
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT
            [User].[id],
            [projects].[id] AS [projects.id],
            [projects->owner].[id] AS [projects.owner.id],
            [projects->owner->projects].[id] AS [projects.owner.projects.id]
          FROM [mySchema].[Users] AS [User]
          LEFT OUTER JOIN [mySchema].[Projects] AS [projects]
            ON [User].[id] = [projects].[userId]
          LEFT OUTER JOIN [mySchema].[Users] AS [projects->owner]
            ON [projects].[ownerId] = [projects->owner].[id]
          LEFT OUTER JOIN [mySchema].[Projects] AS [projects->owner->projects]
            ON [projects->owner].[id] = [projects->owner->projects].[userId];
        `,
        sqlite3: `
          SELECT
            \`User\`.\`id\`,
            \`projects\`.\`id\` AS \`projects.id\`,
            \`projects->owner\`.\`id\` AS \`projects.owner.id\`,
            \`projects->owner->projects\`.\`id\` AS \`projects.owner.projects.id\`
          FROM \`mySchema.Users\` AS \`User\`
          LEFT OUTER JOIN \`mySchema.Projects\` AS \`projects\`
            ON \`User\`.\`id\` = \`projects\`.\`userId\`
          LEFT OUTER JOIN \`mySchema.Users\` AS \`projects->owner\`
            ON \`projects\`.\`ownerId\` = \`projects->owner\`.\`id\`
          LEFT OUTER JOIN \`mySchema.Projects\` AS \`projects->owner->projects\`
            ON \`projects->owner\`.\`id\` = \`projects->owner->projects\`.\`userId\`;
        `,
        oracle: `
          SELECT
            "User"."id",
            "projects"."id" AS "projects.id",
            "projects->owner"."id" AS "projects.owner.id",
            "projects->owner->projects"."id" AS "projects.owner.projects.id"
          FROM "mySchema"."Users" "User"
          LEFT OUTER JOIN "mySchema"."Projects" "projects"
            ON "User"."id" = "projects"."userId"
          LEFT OUTER JOIN "mySchema"."Users" "projects->owner"
            ON "projects"."ownerId" = "projects->owner"."id"
          LEFT OUTER JOIN "mySchema"."Projects" "projects->owner->projects"
            ON "projects->owner"."id" = "projects->owner->projects"."userId";
        `,
      });
    });

    it('does not schema-qualify the source table alias in a belongsToMany JOIN condition', () => {
      const { schemaQueryGenerator, User } = schemaVars;

      const sql = schemaQueryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            include: [{ association: User.associations.tags, attributes: ['id'] }],
          }).include,
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT
            [User].[id],
            [tags].[id] AS [tags.id],
            [tags->UserTags].[createdAt] AS [tags.UserTags.createdAt],
            [tags->UserTags].[updatedAt] AS [tags.UserTags.updatedAt],
            [tags->UserTags].[tagId] AS [tags.UserTags.tagId],
            [tags->UserTags].[userId] AS [tags.UserTags.userId]
          FROM [mySchema].[Users] AS [User]
          LEFT OUTER JOIN (
            [mySchema].[UserTags] AS [tags->UserTags]
            INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->UserTags].[tagId]
          )
            ON [User].[id] = [tags->UserTags].[userId];
        `,
        sqlite3: `
          SELECT
            \`User\`.\`id\`,
            \`tags\`.\`id\` AS \`tags.id\`,
            \`tags->UserTags\`.\`createdAt\` AS \`tags.UserTags.createdAt\`,
            \`tags->UserTags\`.\`updatedAt\` AS \`tags.UserTags.updatedAt\`,
            \`tags->UserTags\`.\`tagId\` AS \`tags.UserTags.tagId\`,
            \`tags->UserTags\`.\`userId\` AS \`tags.UserTags.userId\`
          FROM \`mySchema.Users\` AS \`User\`
          LEFT OUTER JOIN (
            \`mySchema.UserTags\` AS \`tags->UserTags\`
            INNER JOIN \`mySchema.Tags\` AS \`tags\` ON \`tags\`.\`id\` = \`tags->UserTags\`.\`tagId\`
          )
            ON \`User\`.\`id\` = \`tags->UserTags\`.\`userId\`;
        `,
        oracle: `
          SELECT
            "User"."id",
            "tags"."id" AS "tags.id",
            "tags->UserTags"."createdAt" AS "tags.UserTags.createdAt",
            "tags->UserTags"."updatedAt" AS "tags.UserTags.updatedAt",
            "tags->UserTags"."tagId" AS "tags.UserTags.tagId",
            "tags->UserTags"."userId" AS "tags.UserTags.userId"
          FROM "mySchema"."Users" "User"
          LEFT OUTER JOIN (
            "mySchema"."UserTags" "tags->UserTags"
            INNER JOIN "mySchema"."Tags" "tags" ON "tags"."id" = "tags->UserTags"."tagId"
          )
            ON "User"."id" = "tags->UserTags"."userId";
        `,
      });
    });

    it('does not schema-qualify the main table alias in a subquery JOIN condition', () => {
      const { schemaQueryGenerator, User } = schemaVars;

      const sql = schemaQueryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            limit: 5,
            include: [
              {
                association: User.associations.projects,
                attributes: ['id'],
                required: true,
                subQuery: true,
              },
              { association: User.associations.mainProject, attributes: ['id'] },
            ],
          }).include,
          limit: 5,
          offset: 0,
          subQuery: true,
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT [User].*, [mainProject].[id] AS [mainProject.id]
          FROM (
            SELECT [User].[id], [projects].[id] AS [projects.id], [User].[mainProjectId]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN [mySchema].[Projects] AS [projects] ON [User].[id] = [projects].[userId]
            WHERE EXISTS (
              SELECT [userId] FROM [mySchema].[Projects] AS [projects]
              WHERE [projects].[userId] = [User].[id]
            )
            ORDER BY [User].[id] LIMIT 5
          ) AS [User]
          LEFT OUTER JOIN [mySchema].[Projects] AS [mainProject]
            ON [User].[mainProjectId] = [mainProject].[id];
        `,
        sqlite3: `
          SELECT \`User\`.*, \`mainProject\`.\`id\` AS \`mainProject.id\`
          FROM (
            SELECT \`User\`.\`id\`, \`projects\`.\`id\` AS \`projects.id\`, \`User\`.\`mainProjectId\`
            FROM \`mySchema.Users\` AS \`User\`
            INNER JOIN \`mySchema.Projects\` AS \`projects\` ON \`User\`.\`id\` = \`projects\`.\`userId\`
            WHERE EXISTS (
              SELECT \`userId\` FROM \`mySchema.Projects\` AS \`projects\`
              WHERE \`projects\`.\`userId\` = \`User\`.\`id\`
            )
            ORDER BY \`User\`.\`id\` LIMIT 5
          ) AS \`User\`
          LEFT OUTER JOIN \`mySchema.Projects\` AS \`mainProject\`
            ON \`User\`.\`mainProjectId\` = \`mainProject\`.\`id\`;
        `,
        mssql: `
          SELECT [User].*, [mainProject].[id] AS [mainProject.id]
          FROM (
            SELECT [User].[id], [projects].[id] AS [projects.id], [User].[mainProjectId]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN [mySchema].[Projects] AS [projects] ON [User].[id] = [projects].[userId]
            WHERE EXISTS (
              SELECT [userId] FROM [mySchema].[Projects] AS [projects]
              WHERE [projects].[userId] = [User].[id]
            )
            ORDER BY [User].[id] OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) AS [User]
          LEFT OUTER JOIN [mySchema].[Projects] AS [mainProject]
            ON [User].[mainProjectId] = [mainProject].[id];
        `,
        'db2 ibmi': `
          SELECT [User].*, [mainProject].[id] AS [mainProject.id]
          FROM (
            SELECT [User].[id], [projects].[id] AS [projects.id], [User].[mainProjectId]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN [mySchema].[Projects] AS [projects] ON [User].[id] = [projects].[userId]
            WHERE EXISTS (
              SELECT [userId] FROM [mySchema].[Projects] AS [projects]
              WHERE [projects].[userId] = [User].[id]
            )
            ORDER BY [User].[id] FETCH NEXT 5 ROWS ONLY
          ) AS [User]
          LEFT OUTER JOIN [mySchema].[Projects] AS [mainProject]
            ON [User].[mainProjectId] = [mainProject].[id];
        `,
        oracle: `
          SELECT "User".*, "mainProject"."id" AS "mainProject.id"
          FROM (
            SELECT "User"."id", "projects"."id" AS "projects.id", "User"."mainProjectId"
            FROM "mySchema"."Users" "User"
            INNER JOIN "mySchema"."Projects" "projects" ON "User"."id" = "projects"."userId"
            WHERE EXISTS (
              SELECT "userId" FROM "mySchema"."Projects" "projects"
              WHERE "projects"."userId" = "User"."id"
            )
            ORDER BY "User"."id" OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) "User"
          LEFT OUTER JOIN "mySchema"."Projects" "mainProject"
            ON "User"."mainProjectId" = "mainProject"."id";
        `,
      });
    });

    it('does not schema-qualify the parent table alias in a subquery filter', () => {
      const { schemaQueryGenerator, User, Project } = schemaVars;

      const sql = schemaQueryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            limit: 5,
            include: [
              {
                association: User.associations.projects,
                attributes: ['id'],
                required: true,
                subQuery: true,
                include: [
                  { association: Project.associations.owner, attributes: ['id'], required: true },
                ],
              },
            ],
          }).include,
          limit: 5,
          offset: 0,
          subQuery: true,
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT [User].*
          FROM (
            SELECT
              [User].[id],
              [projects].[id] AS [projects.id],
              [projects->owner].[id] AS [projects.owner.id]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN [mySchema].[Projects] AS [projects] ON [User].[id] = [projects].[userId]
            INNER JOIN [mySchema].[Users] AS [projects->owner] ON [projects].[ownerId] = [projects->owner].[id]
            WHERE EXISTS (
              SELECT [projects].[userId]
              FROM [mySchema].[Projects] AS [projects]
              INNER JOIN [mySchema].[Users] AS [owner] ON [projects].[ownerId] = [owner].[id]
              WHERE [projects].[userId] = [User].[id]
            )
            ORDER BY [User].[id] LIMIT 5
          ) AS [User];
        `,
        sqlite3: `
          SELECT \`User\`.*
          FROM (
            SELECT
              \`User\`.\`id\`,
              \`projects\`.\`id\` AS \`projects.id\`,
              \`projects->owner\`.\`id\` AS \`projects.owner.id\`
            FROM \`mySchema.Users\` AS \`User\`
            INNER JOIN \`mySchema.Projects\` AS \`projects\` ON \`User\`.\`id\` = \`projects\`.\`userId\`
            INNER JOIN \`mySchema.Users\` AS \`projects->owner\` ON \`projects\`.\`ownerId\` = \`projects->owner\`.\`id\`
            WHERE EXISTS (
              SELECT \`projects\`.\`userId\`
              FROM \`mySchema.Projects\` AS \`projects\`
              INNER JOIN \`mySchema.Users\` AS \`owner\` ON \`projects\`.\`ownerId\` = \`owner\`.\`id\`
              WHERE \`projects\`.\`userId\` = \`User\`.\`id\`
            )
            ORDER BY \`User\`.\`id\` LIMIT 5
          ) AS \`User\`;
        `,
        mssql: `
          SELECT [User].*
          FROM (
            SELECT
              [User].[id],
              [projects].[id] AS [projects.id],
              [projects->owner].[id] AS [projects.owner.id]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN [mySchema].[Projects] AS [projects] ON [User].[id] = [projects].[userId]
            INNER JOIN [mySchema].[Users] AS [projects->owner] ON [projects].[ownerId] = [projects->owner].[id]
            WHERE EXISTS (
              SELECT [projects].[userId]
              FROM [mySchema].[Projects] AS [projects]
              INNER JOIN [mySchema].[Users] AS [owner] ON [projects].[ownerId] = [owner].[id]
              WHERE [projects].[userId] = [User].[id]
            )
            ORDER BY [User].[id] OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) AS [User];
        `,
        'db2 ibmi': `
          SELECT [User].*
          FROM (
            SELECT
              [User].[id],
              [projects].[id] AS [projects.id],
              [projects->owner].[id] AS [projects.owner.id]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN [mySchema].[Projects] AS [projects] ON [User].[id] = [projects].[userId]
            INNER JOIN [mySchema].[Users] AS [projects->owner] ON [projects].[ownerId] = [projects->owner].[id]
            WHERE EXISTS (
              SELECT [projects].[userId]
              FROM [mySchema].[Projects] AS [projects]
              INNER JOIN [mySchema].[Users] AS [owner] ON [projects].[ownerId] = [owner].[id]
              WHERE [projects].[userId] = [User].[id]
            )
            ORDER BY [User].[id] FETCH NEXT 5 ROWS ONLY
          ) AS [User];
        `,
        oracle: `
          SELECT "User".*
          FROM (
            SELECT
              "User"."id",
              "projects"."id" AS "projects.id",
              "projects->owner"."id" AS "projects.owner.id"
            FROM "mySchema"."Users" "User"
            INNER JOIN "mySchema"."Projects" "projects" ON "User"."id" = "projects"."userId"
            INNER JOIN "mySchema"."Users" "projects->owner" ON "projects"."ownerId" = "projects->owner"."id"
            WHERE EXISTS (
              SELECT "projects"."userId"
              FROM "mySchema"."Projects" "projects"
              INNER JOIN "mySchema"."Users" "owner" ON "projects"."ownerId" = "owner"."id"
              WHERE "projects"."userId" = "User"."id"
            )
            ORDER BY "User"."id" OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) "User";
        `,
      });
    });

    it('does not schema-qualify the parent table alias in a belongsToMany subquery filter', () => {
      const { schemaQueryGenerator, User } = schemaVars;

      const sql = schemaQueryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            limit: 5,
            include: [
              {
                association: User.associations.tags,
                attributes: ['id'],
                required: true,
                subQuery: true,
              },
            ],
          }).include,
          limit: 5,
          offset: 0,
          subQuery: true,
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT
            [User].*,
            [tags->UserTags].[createdAt] AS [tags.UserTags.createdAt],
            [tags->UserTags].[updatedAt] AS [tags.UserTags.updatedAt],
            [tags->UserTags].[tagId] AS [tags.UserTags.tagId],
            [tags->UserTags].[userId] AS [tags.UserTags.userId]
          FROM (
            SELECT [User].[id], [tags].[id] AS [tags.id]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN (
              [mySchema].[UserTags] AS [tags->UserTags]
              INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->UserTags].[tagId]
            )
              ON [User].[id] = [tags->UserTags].[userId]
            WHERE EXISTS (
              SELECT [UserTags].[tagId]
              FROM [mySchema].[UserTags] AS [UserTags]
              INNER JOIN [mySchema].[Tags] AS [tag] ON [UserTags].[tagId] = [tag].[id]
              WHERE [User].[id] = [UserTags].[userId]
            )
            ORDER BY [User].[id] LIMIT 5
          ) AS [User];
        `,
        sqlite3: `
          SELECT
            \`User\`.*,
            \`tags->UserTags\`.\`createdAt\` AS \`tags.UserTags.createdAt\`,
            \`tags->UserTags\`.\`updatedAt\` AS \`tags.UserTags.updatedAt\`,
            \`tags->UserTags\`.\`tagId\` AS \`tags.UserTags.tagId\`,
            \`tags->UserTags\`.\`userId\` AS \`tags.UserTags.userId\`
          FROM (
            SELECT \`User\`.\`id\`, \`tags\`.\`id\` AS \`tags.id\`
            FROM \`mySchema.Users\` AS \`User\`
            INNER JOIN (
              \`mySchema.UserTags\` AS \`tags->UserTags\`
              INNER JOIN \`mySchema.Tags\` AS \`tags\` ON \`tags\`.\`id\` = \`tags->UserTags\`.\`tagId\`
            )
              ON \`User\`.\`id\` = \`tags->UserTags\`.\`userId\`
            WHERE EXISTS (
              SELECT \`UserTags\`.\`tagId\`
              FROM \`mySchema.UserTags\` AS \`UserTags\`
              INNER JOIN \`mySchema.Tags\` AS \`tag\` ON \`UserTags\`.\`tagId\` = \`tag\`.\`id\`
              WHERE \`User\`.\`id\` = \`UserTags\`.\`userId\`
            )
            ORDER BY \`User\`.\`id\` LIMIT 5
          ) AS \`User\`;
        `,
        mssql: `
          SELECT
            [User].*,
            [tags->UserTags].[createdAt] AS [tags.UserTags.createdAt],
            [tags->UserTags].[updatedAt] AS [tags.UserTags.updatedAt],
            [tags->UserTags].[tagId] AS [tags.UserTags.tagId],
            [tags->UserTags].[userId] AS [tags.UserTags.userId]
          FROM (
            SELECT [User].[id], [tags].[id] AS [tags.id]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN (
              [mySchema].[UserTags] AS [tags->UserTags]
              INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->UserTags].[tagId]
            )
              ON [User].[id] = [tags->UserTags].[userId]
            WHERE EXISTS (
              SELECT [UserTags].[tagId]
              FROM [mySchema].[UserTags] AS [UserTags]
              INNER JOIN [mySchema].[Tags] AS [tag] ON [UserTags].[tagId] = [tag].[id]
              WHERE [User].[id] = [UserTags].[userId]
            )
            ORDER BY [User].[id] OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) AS [User];
        `,
        'db2 ibmi': `
          SELECT
            [User].*,
            [tags->UserTags].[createdAt] AS [tags.UserTags.createdAt],
            [tags->UserTags].[updatedAt] AS [tags.UserTags.updatedAt],
            [tags->UserTags].[tagId] AS [tags.UserTags.tagId],
            [tags->UserTags].[userId] AS [tags.UserTags.userId]
          FROM (
            SELECT [User].[id], [tags].[id] AS [tags.id]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN (
              [mySchema].[UserTags] AS [tags->UserTags]
              INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->UserTags].[tagId]
            )
              ON [User].[id] = [tags->UserTags].[userId]
            WHERE EXISTS (
              SELECT [UserTags].[tagId]
              FROM [mySchema].[UserTags] AS [UserTags]
              INNER JOIN [mySchema].[Tags] AS [tag] ON [UserTags].[tagId] = [tag].[id]
              WHERE [User].[id] = [UserTags].[userId]
            )
            ORDER BY [User].[id] FETCH NEXT 5 ROWS ONLY
          ) AS [User];
        `,
        oracle: `
          SELECT
            "User".*,
            "tags->UserTags"."createdAt" AS "tags.UserTags.createdAt",
            "tags->UserTags"."updatedAt" AS "tags.UserTags.updatedAt",
            "tags->UserTags"."tagId" AS "tags.UserTags.tagId",
            "tags->UserTags"."userId" AS "tags.UserTags.userId"
          FROM (
            SELECT "User"."id", "tags"."id" AS "tags.id"
            FROM "mySchema"."Users" "User"
            INNER JOIN (
              "mySchema"."UserTags" "tags->UserTags"
              INNER JOIN "mySchema"."Tags" "tags" ON "tags"."id" = "tags->UserTags"."tagId"
            )
              ON "User"."id" = "tags->UserTags"."userId"
            WHERE EXISTS (
              SELECT "UserTags"."tagId"
              FROM "mySchema"."UserTags" "UserTags"
              INNER JOIN "mySchema"."Tags" "tag" ON "UserTags"."tagId" = "tag"."id"
              WHERE "User"."id" = "UserTags"."userId"
            )
            ORDER BY "User"."id" OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) "User";
        `,
      });
    });

    it('uses the association sourceKey in a belongsToMany subquery filter', () => {
      const { schemaQueryGenerator, User } = schemaVars;

      const sql = schemaQueryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            limit: 5,
            include: [
              {
                association: User.associations.uuidTags,
                attributes: ['id'],
                required: true,
                subQuery: true,
              },
            ],
          }).include,
          limit: 5,
          offset: 0,
          subQuery: true,
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT
            [User].*,
            [uuidTags->UserUuidTags].[createdAt] AS [uuidTags.UserUuidTags.createdAt],
            [uuidTags->UserUuidTags].[updatedAt] AS [uuidTags.UserUuidTags.updatedAt],
            [uuidTags->UserUuidTags].[tagId] AS [uuidTags.UserUuidTags.tagId],
            [uuidTags->UserUuidTags].[userUuid] AS [uuidTags.UserUuidTags.userUuid]
          FROM (
            SELECT [User].[id], [uuidTags].[id] AS [uuidTags.id]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN (
              [mySchema].[UserUuidTags] AS [uuidTags->UserUuidTags]
              INNER JOIN [mySchema].[Tags] AS [uuidTags] ON [uuidTags].[id] = [uuidTags->UserUuidTags].[tagId]
            )
              ON [User].[uuid] = [uuidTags->UserUuidTags].[userUuid]
            WHERE EXISTS (
              SELECT [UserUuidTags].[tagId]
              FROM [mySchema].[UserUuidTags] AS [UserUuidTags]
              INNER JOIN [mySchema].[Tags] AS [uuidTag] ON [UserUuidTags].[tagId] = [uuidTag].[id]
              WHERE [User].[uuid] = [UserUuidTags].[userUuid]
            )
            ORDER BY [User].[id] LIMIT 5
          ) AS [User];
        `,
        sqlite3: `
          SELECT
            \`User\`.*,
            \`uuidTags->UserUuidTags\`.\`createdAt\` AS \`uuidTags.UserUuidTags.createdAt\`,
            \`uuidTags->UserUuidTags\`.\`updatedAt\` AS \`uuidTags.UserUuidTags.updatedAt\`,
            \`uuidTags->UserUuidTags\`.\`tagId\` AS \`uuidTags.UserUuidTags.tagId\`,
            \`uuidTags->UserUuidTags\`.\`userUuid\` AS \`uuidTags.UserUuidTags.userUuid\`
          FROM (
            SELECT \`User\`.\`id\`, \`uuidTags\`.\`id\` AS \`uuidTags.id\`
            FROM \`mySchema.Users\` AS \`User\`
            INNER JOIN (
              \`mySchema.UserUuidTags\` AS \`uuidTags->UserUuidTags\`
              INNER JOIN \`mySchema.Tags\` AS \`uuidTags\` ON \`uuidTags\`.\`id\` = \`uuidTags->UserUuidTags\`.\`tagId\`
            )
              ON \`User\`.\`uuid\` = \`uuidTags->UserUuidTags\`.\`userUuid\`
            WHERE EXISTS (
              SELECT \`UserUuidTags\`.\`tagId\`
              FROM \`mySchema.UserUuidTags\` AS \`UserUuidTags\`
              INNER JOIN \`mySchema.Tags\` AS \`uuidTag\` ON \`UserUuidTags\`.\`tagId\` = \`uuidTag\`.\`id\`
              WHERE \`User\`.\`uuid\` = \`UserUuidTags\`.\`userUuid\`
            )
            ORDER BY \`User\`.\`id\` LIMIT 5
          ) AS \`User\`;
        `,
        mssql: `
          SELECT
            [User].*,
            [uuidTags->UserUuidTags].[createdAt] AS [uuidTags.UserUuidTags.createdAt],
            [uuidTags->UserUuidTags].[updatedAt] AS [uuidTags.UserUuidTags.updatedAt],
            [uuidTags->UserUuidTags].[tagId] AS [uuidTags.UserUuidTags.tagId],
            [uuidTags->UserUuidTags].[userUuid] AS [uuidTags.UserUuidTags.userUuid]
          FROM (
            SELECT [User].[id], [uuidTags].[id] AS [uuidTags.id]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN (
              [mySchema].[UserUuidTags] AS [uuidTags->UserUuidTags]
              INNER JOIN [mySchema].[Tags] AS [uuidTags] ON [uuidTags].[id] = [uuidTags->UserUuidTags].[tagId]
            )
              ON [User].[uuid] = [uuidTags->UserUuidTags].[userUuid]
            WHERE EXISTS (
              SELECT [UserUuidTags].[tagId]
              FROM [mySchema].[UserUuidTags] AS [UserUuidTags]
              INNER JOIN [mySchema].[Tags] AS [uuidTag] ON [UserUuidTags].[tagId] = [uuidTag].[id]
              WHERE [User].[uuid] = [UserUuidTags].[userUuid]
            )
            ORDER BY [User].[id] OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) AS [User];
        `,
        'db2 ibmi': `
          SELECT
            [User].*,
            [uuidTags->UserUuidTags].[createdAt] AS [uuidTags.UserUuidTags.createdAt],
            [uuidTags->UserUuidTags].[updatedAt] AS [uuidTags.UserUuidTags.updatedAt],
            [uuidTags->UserUuidTags].[tagId] AS [uuidTags.UserUuidTags.tagId],
            [uuidTags->UserUuidTags].[userUuid] AS [uuidTags.UserUuidTags.userUuid]
          FROM (
            SELECT [User].[id], [uuidTags].[id] AS [uuidTags.id]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN (
              [mySchema].[UserUuidTags] AS [uuidTags->UserUuidTags]
              INNER JOIN [mySchema].[Tags] AS [uuidTags] ON [uuidTags].[id] = [uuidTags->UserUuidTags].[tagId]
            )
              ON [User].[uuid] = [uuidTags->UserUuidTags].[userUuid]
            WHERE EXISTS (
              SELECT [UserUuidTags].[tagId]
              FROM [mySchema].[UserUuidTags] AS [UserUuidTags]
              INNER JOIN [mySchema].[Tags] AS [uuidTag] ON [UserUuidTags].[tagId] = [uuidTag].[id]
              WHERE [User].[uuid] = [UserUuidTags].[userUuid]
            )
            ORDER BY [User].[id] FETCH NEXT 5 ROWS ONLY
          ) AS [User];
        `,
        oracle: `
          SELECT
            "User".*,
            "uuidTags->UserUuidTags"."createdAt" AS "uuidTags.UserUuidTags.createdAt",
            "uuidTags->UserUuidTags"."updatedAt" AS "uuidTags.UserUuidTags.updatedAt",
            "uuidTags->UserUuidTags"."tagId" AS "uuidTags.UserUuidTags.tagId",
            "uuidTags->UserUuidTags"."userUuid" AS "uuidTags.UserUuidTags.userUuid"
          FROM (
            SELECT "User"."id", "uuidTags"."id" AS "uuidTags.id"
            FROM "mySchema"."Users" "User"
            INNER JOIN (
              "mySchema"."UserUuidTags" "uuidTags->UserUuidTags"
              INNER JOIN "mySchema"."Tags" "uuidTags" ON "uuidTags"."id" = "uuidTags->UserUuidTags"."tagId"
            )
              ON "User"."uuid" = "uuidTags->UserUuidTags"."userUuid"
            WHERE EXISTS (
              SELECT "UserUuidTags"."tagId"
              FROM "mySchema"."UserUuidTags" "UserUuidTags"
              INNER JOIN "mySchema"."Tags" "uuidTag" ON "UserUuidTags"."tagId" = "uuidTag"."id"
              WHERE "User"."uuid" = "UserUuidTags"."userUuid"
            )
            ORDER BY "User"."id" OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) "User";
        `,
      });
    });

    it('does not schema-qualify table aliases in a belongsToMany JOIN condition with minified aliases', () => {
      const { schemaQueryGenerator, User } = schemaVars;

      const sql = schemaQueryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            limit: 5,
            include: [{ association: User.associations.tags, attributes: ['id'], required: true }],
          }).include,
          limit: 5,
          offset: 0,
          subQuery: true,
          minifyAliases: true,
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT
            [User].*,
            [tags].[id] AS [_0],
            [tags->UserTags].[createdAt] AS [_1],
            [tags->UserTags].[updatedAt] AS [_2],
            [tags->UserTags].[tagId] AS [_3],
            [tags->UserTags].[userId] AS [_4]
          FROM (
            SELECT [User].[id]
            FROM [mySchema].[Users] AS [User]
            WHERE EXISTS (
              SELECT [UserTags].[tagId]
              FROM [mySchema].[UserTags] AS [UserTags]
              INNER JOIN [mySchema].[Tags] AS [tag] ON [UserTags].[tagId] = [tag].[id]
              WHERE [User].[id] = [UserTags].[userId]
            )
            ORDER BY [User].[id] LIMIT 5
          ) AS [User]
          INNER JOIN (
            [mySchema].[UserTags] AS [tags->UserTags]
            INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->UserTags].[tagId]
          )
            ON [User].[id] = [tags->UserTags].[userId];
        `,
        sqlite3: `
          SELECT
            \`User\`.*,
            \`tags\`.\`id\` AS \`_0\`,
            \`tags->UserTags\`.\`createdAt\` AS \`_1\`,
            \`tags->UserTags\`.\`updatedAt\` AS \`_2\`,
            \`tags->UserTags\`.\`tagId\` AS \`_3\`,
            \`tags->UserTags\`.\`userId\` AS \`_4\`
          FROM (
            SELECT \`User\`.\`id\`
            FROM \`mySchema.Users\` AS \`User\`
            WHERE EXISTS (
              SELECT \`UserTags\`.\`tagId\`
              FROM \`mySchema.UserTags\` AS \`UserTags\`
              INNER JOIN \`mySchema.Tags\` AS \`tag\` ON \`UserTags\`.\`tagId\` = \`tag\`.\`id\`
              WHERE \`User\`.\`id\` = \`UserTags\`.\`userId\`
            )
            ORDER BY \`User\`.\`id\` LIMIT 5
          ) AS \`User\`
          INNER JOIN (
            \`mySchema.UserTags\` AS \`tags->UserTags\`
            INNER JOIN \`mySchema.Tags\` AS \`tags\` ON \`tags\`.\`id\` = \`tags->UserTags\`.\`tagId\`
          )
            ON \`User\`.\`id\` = \`tags->UserTags\`.\`userId\`;
        `,
        mssql: `
          SELECT
            [User].*,
            [tags].[id] AS [_0],
            [tags->UserTags].[createdAt] AS [_1],
            [tags->UserTags].[updatedAt] AS [_2],
            [tags->UserTags].[tagId] AS [_3],
            [tags->UserTags].[userId] AS [_4]
          FROM (
            SELECT [User].[id]
            FROM [mySchema].[Users] AS [User]
            WHERE EXISTS (
              SELECT [UserTags].[tagId]
              FROM [mySchema].[UserTags] AS [UserTags]
              INNER JOIN [mySchema].[Tags] AS [tag] ON [UserTags].[tagId] = [tag].[id]
              WHERE [User].[id] = [UserTags].[userId]
            )
            ORDER BY [User].[id] OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) AS [User]
          INNER JOIN (
            [mySchema].[UserTags] AS [tags->UserTags]
            INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->UserTags].[tagId]
          )
            ON [User].[id] = [tags->UserTags].[userId];
        `,
        'db2 ibmi': `
          SELECT
            [User].*,
            [tags].[id] AS [_0],
            [tags->UserTags].[createdAt] AS [_1],
            [tags->UserTags].[updatedAt] AS [_2],
            [tags->UserTags].[tagId] AS [_3],
            [tags->UserTags].[userId] AS [_4]
          FROM (
            SELECT [User].[id]
            FROM [mySchema].[Users] AS [User]
            WHERE EXISTS (
              SELECT [UserTags].[tagId]
              FROM [mySchema].[UserTags] AS [UserTags]
              INNER JOIN [mySchema].[Tags] AS [tag] ON [UserTags].[tagId] = [tag].[id]
              WHERE [User].[id] = [UserTags].[userId]
            )
            ORDER BY [User].[id] FETCH NEXT 5 ROWS ONLY
          ) AS [User]
          INNER JOIN (
            [mySchema].[UserTags] AS [tags->UserTags]
            INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->UserTags].[tagId]
          )
            ON [User].[id] = [tags->UserTags].[userId];
        `,
        oracle: `
          SELECT
            "User".*,
            "tags"."id" AS "_0",
            "tags->UserTags"."createdAt" AS "_1",
            "tags->UserTags"."updatedAt" AS "_2",
            "tags->UserTags"."tagId" AS "_3",
            "tags->UserTags"."userId" AS "_4"
          FROM (
            SELECT "User"."id"
            FROM "mySchema"."Users" "User"
            WHERE EXISTS (
              SELECT "UserTags"."tagId"
              FROM "mySchema"."UserTags" "UserTags"
              INNER JOIN "mySchema"."Tags" "tag" ON "UserTags"."tagId" = "tag"."id"
              WHERE "User"."id" = "UserTags"."userId"
            )
            ORDER BY "User"."id" OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) "User"
          INNER JOIN (
            "mySchema"."UserTags" "tags->UserTags"
            INNER JOIN "mySchema"."Tags" "tags" ON "tags"."id" = "tags->UserTags"."tagId"
          )
            ON "User"."id" = "tags->UserTags"."userId";
        `,
      });
    });

    it('does not schema-qualify the projected source column of a nested belongsToMany JOIN with minified aliases', () => {
      const { schemaQueryGenerator, User, Project } = schemaVars;

      const sql = schemaQueryGenerator.selectQuery(
        User.table,
        {
          model: User,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: User,
            limit: 5,
            include: [
              {
                association: User.associations.mainProject,
                attributes: [],
                required: true,
                include: [
                  {
                    association: Project.associations.tags,
                    attributes: ['id'],
                    required: true,
                  },
                ],
              },
            ],
          }).include,
          limit: 5,
          offset: 0,
          subQuery: true,
          minifyAliases: true,
        },
        User,
      );

      expectsql(sql, {
        default: `
          SELECT
            [User].*,
            [mainProject->tags].[id] AS [_0],
            [mainProject->tags->ProjectTags].[createdAt] AS [_1],
            [mainProject->tags->ProjectTags].[updatedAt] AS [_2],
            [mainProject->tags->ProjectTags].[tagId] AS [_3],
            [mainProject->tags->ProjectTags].[projectId] AS [_4]
          FROM (
            SELECT [User].[id], [mainProject].[id] AS [_5]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN [mySchema].[Projects] AS [mainProject]
              ON [User].[mainProjectId] = [mainProject].[id]
            WHERE EXISTS (
              SELECT [mainProject].[id]
              FROM [mySchema].[Projects] AS [mainProject]
              INNER JOIN (
                [mySchema].[ProjectTags] AS [tags->ProjectTags]
                INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->ProjectTags].[tagId]
              )
                ON [mainProject].[id] = [tags->ProjectTags].[projectId]
              WHERE [mainProject].[id] = [User].[mainProjectId]
            )
            ORDER BY [User].[id] LIMIT 5
          ) AS [User]
          INNER JOIN (
            [mySchema].[ProjectTags] AS [mainProject->tags->ProjectTags]
            INNER JOIN [mySchema].[Tags] AS [mainProject->tags] ON [mainProject->tags].[id] = [mainProject->tags->ProjectTags].[tagId]
          )
            ON [_5] = [mainProject->tags->ProjectTags].[projectId];
        `,
        sqlite3: `
          SELECT
            \`User\`.*,
            \`mainProject->tags\`.\`id\` AS \`_0\`,
            \`mainProject->tags->ProjectTags\`.\`createdAt\` AS \`_1\`,
            \`mainProject->tags->ProjectTags\`.\`updatedAt\` AS \`_2\`,
            \`mainProject->tags->ProjectTags\`.\`tagId\` AS \`_3\`,
            \`mainProject->tags->ProjectTags\`.\`projectId\` AS \`_4\`
          FROM (
            SELECT \`User\`.\`id\`, \`mainProject\`.\`id\` AS \`_5\`
            FROM \`mySchema.Users\` AS \`User\`
            INNER JOIN \`mySchema.Projects\` AS \`mainProject\`
              ON \`User\`.\`mainProjectId\` = \`mainProject\`.\`id\`
            WHERE EXISTS (
              SELECT \`mainProject\`.\`id\`
              FROM \`mySchema.Projects\` AS \`mainProject\`
              INNER JOIN (
                \`mySchema.ProjectTags\` AS \`tags->ProjectTags\`
                INNER JOIN \`mySchema.Tags\` AS \`tags\` ON \`tags\`.\`id\` = \`tags->ProjectTags\`.\`tagId\`
              )
                ON \`mainProject\`.\`id\` = \`tags->ProjectTags\`.\`projectId\`
              WHERE \`mainProject\`.\`id\` = \`User\`.\`mainProjectId\`
            )
            ORDER BY \`User\`.\`id\` LIMIT 5
          ) AS \`User\`
          INNER JOIN (
            \`mySchema.ProjectTags\` AS \`mainProject->tags->ProjectTags\`
            INNER JOIN \`mySchema.Tags\` AS \`mainProject->tags\` ON \`mainProject->tags\`.\`id\` = \`mainProject->tags->ProjectTags\`.\`tagId\`
          )
            ON \`_5\` = \`mainProject->tags->ProjectTags\`.\`projectId\`;
        `,
        mssql: `
          SELECT
            [User].*,
            [mainProject->tags].[id] AS [_0],
            [mainProject->tags->ProjectTags].[createdAt] AS [_1],
            [mainProject->tags->ProjectTags].[updatedAt] AS [_2],
            [mainProject->tags->ProjectTags].[tagId] AS [_3],
            [mainProject->tags->ProjectTags].[projectId] AS [_4]
          FROM (
            SELECT [User].[id], [mainProject].[id] AS [_5]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN [mySchema].[Projects] AS [mainProject]
              ON [User].[mainProjectId] = [mainProject].[id]
            WHERE EXISTS (
              SELECT [mainProject].[id]
              FROM [mySchema].[Projects] AS [mainProject]
              INNER JOIN (
                [mySchema].[ProjectTags] AS [tags->ProjectTags]
                INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->ProjectTags].[tagId]
              )
                ON [mainProject].[id] = [tags->ProjectTags].[projectId]
              WHERE [mainProject].[id] = [User].[mainProjectId]
            )
            ORDER BY [User].[id] OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) AS [User]
          INNER JOIN (
            [mySchema].[ProjectTags] AS [mainProject->tags->ProjectTags]
            INNER JOIN [mySchema].[Tags] AS [mainProject->tags] ON [mainProject->tags].[id] = [mainProject->tags->ProjectTags].[tagId]
          )
            ON [_5] = [mainProject->tags->ProjectTags].[projectId];
        `,
        'db2 ibmi': `
          SELECT
            [User].*,
            [mainProject->tags].[id] AS [_0],
            [mainProject->tags->ProjectTags].[createdAt] AS [_1],
            [mainProject->tags->ProjectTags].[updatedAt] AS [_2],
            [mainProject->tags->ProjectTags].[tagId] AS [_3],
            [mainProject->tags->ProjectTags].[projectId] AS [_4]
          FROM (
            SELECT [User].[id], [mainProject].[id] AS [_5]
            FROM [mySchema].[Users] AS [User]
            INNER JOIN [mySchema].[Projects] AS [mainProject]
              ON [User].[mainProjectId] = [mainProject].[id]
            WHERE EXISTS (
              SELECT [mainProject].[id]
              FROM [mySchema].[Projects] AS [mainProject]
              INNER JOIN (
                [mySchema].[ProjectTags] AS [tags->ProjectTags]
                INNER JOIN [mySchema].[Tags] AS [tags] ON [tags].[id] = [tags->ProjectTags].[tagId]
              )
                ON [mainProject].[id] = [tags->ProjectTags].[projectId]
              WHERE [mainProject].[id] = [User].[mainProjectId]
            )
            ORDER BY [User].[id] FETCH NEXT 5 ROWS ONLY
          ) AS [User]
          INNER JOIN (
            [mySchema].[ProjectTags] AS [mainProject->tags->ProjectTags]
            INNER JOIN [mySchema].[Tags] AS [mainProject->tags] ON [mainProject->tags].[id] = [mainProject->tags->ProjectTags].[tagId]
          )
            ON [_5] = [mainProject->tags->ProjectTags].[projectId];
        `,
        oracle: `
          SELECT
            "User".*,
            "mainProject->tags"."id" AS "_0",
            "mainProject->tags->ProjectTags"."createdAt" AS "_1",
            "mainProject->tags->ProjectTags"."updatedAt" AS "_2",
            "mainProject->tags->ProjectTags"."tagId" AS "_3",
            "mainProject->tags->ProjectTags"."projectId" AS "_4"
          FROM (
            SELECT "User"."id", "mainProject"."id" AS "_5"
            FROM "mySchema"."Users" "User"
            INNER JOIN "mySchema"."Projects" "mainProject"
              ON "User"."mainProjectId" = "mainProject"."id"
            WHERE EXISTS (
              SELECT "mainProject"."id"
              FROM "mySchema"."Projects" "mainProject"
              INNER JOIN (
                "mySchema"."ProjectTags" "tags->ProjectTags"
                INNER JOIN "mySchema"."Tags" "tags" ON "tags"."id" = "tags->ProjectTags"."tagId"
              )
                ON "mainProject"."id" = "tags->ProjectTags"."projectId"
              WHERE "mainProject"."id" = "User"."mainProjectId"
            )
            ORDER BY "User"."id" OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY
          ) "User"
          INNER JOIN (
            "mySchema"."ProjectTags" "mainProject->tags->ProjectTags"
            INNER JOIN "mySchema"."Tags" "mainProject->tags" ON "mainProject->tags"."id" = "mainProject->tags->ProjectTags"."tagId"
          )
            ON "_5" = "mainProject->tags->ProjectTags"."projectId";
        `,
      });
    });

    it('does not schema-qualify aliases in a belongsToMany nested under a required hasMany with minified aliases', () => {
      const nestedSequelize = createSequelizeInstance({ schema: 'mySchema' });

      interface NFoo extends Model<InferAttributes<NFoo>, InferCreationAttributes<NFoo>> {
        id: CreationOptional<number>;
      }
      const Foo = nestedSequelize.define<NFoo>(
        'SippieFoo',
        { id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true } },
        { timestamps: false },
      );

      interface NBar extends Model<InferAttributes<NBar>, InferCreationAttributes<NBar>> {
        id: CreationOptional<number>;
      }
      const Bar = nestedSequelize.define<NBar>(
        'SippieBar',
        { id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true } },
        { timestamps: false },
      );

      interface NYeet extends Model<InferAttributes<NYeet>, InferCreationAttributes<NYeet>> {
        id: CreationOptional<number>;
      }
      const Yeet = nestedSequelize.define<NYeet>(
        'SippieYeet',
        { id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true } },
        { timestamps: false },
      );

      Foo.hasMany(Bar, { as: 'bars' });
      Bar.belongsToMany(Yeet, { through: 'BarYeets', as: 'yeets' });

      const sql = nestedSequelize.queryGenerator.selectQuery(
        Foo.table,
        {
          model: Foo,
          attributes: ['id'],
          include: _validateIncludedElements({
            model: Foo,
            include: [
              {
                association: Foo.associations.bars,
                attributes: ['id'],
                required: true,
                include: [{ association: Bar.associations.yeets, attributes: ['id'] }],
              },
            ],
          }).include,
          minifyAliases: true,
        },
        Foo,
      );

      expectsql(sql, {
        default: `
          SELECT
            [SippieFoo].[id],
            [bars].[id] AS [_0],
            [bars->yeets].[id] AS [_1],
            [bars->yeets->BarYeets].[createdAt] AS [_2],
            [bars->yeets->BarYeets].[updatedAt] AS [_3],
            [bars->yeets->BarYeets].[sippieYeetId] AS [_4],
            [bars->yeets->BarYeets].[sippieBarId] AS [_5]
          FROM [mySchema].[SippieFoos] AS [SippieFoo]
          INNER JOIN [mySchema].[SippieBars] AS [bars] ON [SippieFoo].[id] = [bars].[sippieFooId]
          LEFT OUTER JOIN (
            [mySchema].[BarYeets] AS [bars->yeets->BarYeets]
            INNER JOIN [mySchema].[SippieYeets] AS [bars->yeets] ON [bars->yeets].[id] = [bars->yeets->BarYeets].[sippieYeetId]
          )
            ON [bars].[id] = [bars->yeets->BarYeets].[sippieBarId];
        `,
        sqlite3: `
          SELECT
            \`SippieFoo\`.\`id\`,
            \`bars\`.\`id\` AS \`_0\`,
            \`bars->yeets\`.\`id\` AS \`_1\`,
            \`bars->yeets->BarYeets\`.\`createdAt\` AS \`_2\`,
            \`bars->yeets->BarYeets\`.\`updatedAt\` AS \`_3\`,
            \`bars->yeets->BarYeets\`.\`sippieYeetId\` AS \`_4\`,
            \`bars->yeets->BarYeets\`.\`sippieBarId\` AS \`_5\`
          FROM \`mySchema.SippieFoos\` AS \`SippieFoo\`
          INNER JOIN \`mySchema.SippieBars\` AS \`bars\` ON \`SippieFoo\`.\`id\` = \`bars\`.\`sippieFooId\`
          LEFT OUTER JOIN (
            \`mySchema.BarYeets\` AS \`bars->yeets->BarYeets\`
            INNER JOIN \`mySchema.SippieYeets\` AS \`bars->yeets\` ON \`bars->yeets\`.\`id\` = \`bars->yeets->BarYeets\`.\`sippieYeetId\`
          )
            ON \`bars\`.\`id\` = \`bars->yeets->BarYeets\`.\`sippieBarId\`;
        `,
        oracle: `
          SELECT
            "SippieFoo"."id",
            "bars"."id" AS "_0",
            "bars->yeets"."id" AS "_1",
            "bars->yeets->BarYeets"."createdAt" AS "_2",
            "bars->yeets->BarYeets"."updatedAt" AS "_3",
            "bars->yeets->BarYeets"."sippieYeetId" AS "_4",
            "bars->yeets->BarYeets"."sippieBarId" AS "_5"
          FROM "mySchema"."SippieFoos" "SippieFoo"
          INNER JOIN "mySchema"."SippieBars" "bars" ON "SippieFoo"."id" = "bars"."sippieFooId"
          LEFT OUTER JOIN (
            "mySchema"."BarYeets" "bars->yeets->BarYeets"
            INNER JOIN "mySchema"."SippieYeets" "bars->yeets" ON "bars->yeets"."id" = "bars->yeets->BarYeets"."sippieYeetId"
          )
            ON "bars"."id" = "bars->yeets->BarYeets"."sippieBarId";
        `,
      });
    });
  });

  describe('previously supported values', () => {
    it('raw replacements for where', () => {
      expect(() => {
        queryGenerator.selectQuery('User', {
          attributes: [[col('*'), 'col_all']],
          // @ts-expect-error -- this is not a valid value anymore
          where: ['name IN (?)', [1, 'test', 3, 'derp']],
        });
      }).to.throwWithCause(
        Error,
        `Invalid Query: expected a plain object, an array or a sequelize SQL method but got 'name IN (?)'`,
      );
    });

    it('raw replacements for nested where', () => {
      expect(() => {
        queryGenerator.selectQuery('User', {
          attributes: [[col('*'), 'col_all']],
          // @ts-expect-error -- this is not a valid value anymore
          where: [['name IN (?)', [1, 'test', 3, 'derp']]],
        });
      }).to.throwWithCause(
        Error,
        `Invalid Query: expected a plain object, an array or a sequelize SQL method but got 'name IN (?)'`,
      );
    });

    it('raw replacements for having', () => {
      expect(() => {
        queryGenerator.selectQuery('User', {
          attributes: [[col('*'), 'col_all']],
          // @ts-expect-error -- this is not a valid value anymore
          having: ['name IN (?)', [1, 'test', 3, 'derp']],
        });
      }).to.throwWithCause(
        Error,
        `Invalid Query: expected a plain object, an array or a sequelize SQL method but got 'name IN (?)'`,
      );
    });

    it('raw replacements for nested having', () => {
      expect(() => {
        queryGenerator.selectQuery('User', {
          attributes: [[col('*'), 'col_all']],
          // @ts-expect-error -- this is not a valid value anymore
          having: [['name IN (?)', [1, 'test', 3, 'derp']]],
        });
      }).to.throwWithCause(
        Error,
        `Invalid Query: expected a plain object, an array or a sequelize SQL method but got 'name IN (?)'`,
      );
    });

    it('raw string from where', () => {
      expect(() => {
        queryGenerator.selectQuery('User', {
          attributes: [[col('*'), 'col_all']],
          // @ts-expect-error -- this is not a valid value anymore
          where: `name = 'something'`,
        });
      }).to.throwWithCause(Error, "Support for `{ where: 'raw query' }` has been removed.");
    });

    it('raw string from having', () => {
      expect(() => {
        queryGenerator.selectQuery('User', {
          attributes: [[col('*'), 'col_all']],
          // @ts-expect-error -- this is not a valid value anymore
          having: `name = 'something'`,
        });
      }).to.throwWithCause(Error, "Support for `{ where: 'raw query' }` has been removed.");
    });

    it('rejects where: null', () => {
      expect(() => {
        queryGenerator.selectQuery('User', {
          attributes: [[col('*'), 'col_all']],
          // @ts-expect-error -- this is not a valid value anymore
          where: null,
        });
      }).to.throwWithCause(
        Error,
        `Invalid Query: expected a plain object, an array or a sequelize SQL method but got null`,
      );
    });

    it('rejects where: primitive', () => {
      expect(() => {
        queryGenerator.selectQuery('User', {
          attributes: [[col('*'), 'col_all']],
          // @ts-expect-error -- this is not a valid value anymore
          where: 1,
        });
      }).to.throwWithCause(
        Error,
        `Invalid Query: expected a plain object, an array or a sequelize SQL method but got 1`,
      );
    });

    it('rejects where: array of primitives', () => {
      expect(() => {
        queryGenerator.selectQuery('User', {
          attributes: [[col('*'), 'col_all']],
          // @ts-expect-error -- this is not a valid value anymore
          where: [''],
        });
      }).to.throwWithCause(
        Error,
        `Invalid Query: expected a plain object, an array or a sequelize SQL method but got ''`,
      );
    });
  });

  describe('minifyAliases', () => {
    const { maxTableAliasLength } = sequelize.dialect.supports;

    function selectWithAliasOfLength(length: number): string {
      const localSequelize = createSequelizeInstance({ minifyAliases: true });
      const Project = localSequelize.define('Project', {}, { timestamps: false });
      const User = localSequelize.define('User', { age: DataTypes.INTEGER }, { timestamps: false });
      const as = 'a'.repeat(length);

      Project.hasMany(User, { as, foreignKey: 'projectId' });

      return localSequelize.queryGenerator.selectQuery(
        Project.table,
        {
          model: Project,
          include: _validateIncludedElements({
            model: Project,
            include: [{ association: Project.associations[as], attributes: [] }],
          }).include,
          order: [[Project.associations[as], 'age', 'ASC']],
          minifyAliases: true,
        },
        Project,
      );
    }

    it('minifies custom attributes', () => {
      const { User } = vars;

      const sql = queryGenerator.selectQuery(
        User.table,
        {
          minifyAliases: true,
          model: User,
          attributes: [[literal('1'), 'customAttr']],
          order: ['customAttr'],
          group: ['customAttr'],
        },
        User,
      );

      expectsql(sql, {
        default: `SELECT 1 AS [_0] FROM [Users] AS [User] GROUP BY [_0] ORDER BY [_0];`,
        oracle: `SELECT 1 AS "_0" FROM "Users" "User" GROUP BY "_0" ORDER BY "_0";`,
      });
    });

    it('quotes minified aliases in join conditions', () => {
      const localSequelize = createSequelizeInstance({ minifyAliases: true });
      const Author = localSequelize.define(
        'Author',
        {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            columnName: 'author_id',
          },
        },
        { timestamps: false },
      );
      const Book = localSequelize.define('Book', {}, { timestamps: false });

      Author.hasMany(Book, { as: 'books', foreignKey: 'authorId' });

      const options = _validateIncludedElements({
        model: Author,
        attributes: [['author_id', 'id']],
        include: [{ association: Author.associations.books, attributes: ['id'] }],
        limit: 1,
        minifyAliases: true,
      });

      const sql = localSequelize.queryGenerator.selectQuery(Author.table, options, Author);

      const quote = (identifier: string) =>
        localSequelize.queryGenerator.quoteIdentifier(identifier);

      expect(sql).to.include(`ON ${quote('_0')} = ${quote('books')}.${quote('authorId')}`);
    });

    it('groups by the column when a minified alias has the same name', () => {
      const { Project } = vars;

      const sql = sequelize.queryGenerator.selectQuery(
        Project.table,
        {
          model: Project,
          attributes: [[fn('SIGN', col('duration')), 'duration']],
          group: ['duration'],
          minifyAliases: true,
        },
        Project,
      );

      expectsql(sql, {
        default:
          'SELECT SIGN([duration]) AS [_0] FROM [Projects] AS [Project] GROUP BY [duration];',
        oracle: 'SELECT SIGN("duration") AS "_0" FROM "Projects" "Project" GROUP BY "duration";',
      });
    });

    it('groups by a minified alias in a subquery when an outer include has a column with that name', () => {
      const localSequelize = createSequelizeInstance({ minifyAliases: true });
      const Task = localSequelize.define(
        'Task',
        { prio: DataTypes.INTEGER },
        { timestamps: false },
      );
      const User = localSequelize.define('User', { age: DataTypes.INTEGER }, { timestamps: false });
      Task.belongsTo(User, { as: 'user', foreignKey: 'userId' });

      const getGroup = (subQuery: boolean) => {
        const options = _validateIncludedElements({
          model: Task,
          attributes: [[fn('ABS', col('prio')), 'age']],
          include: [{ association: Task.associations.user, attributes: [] }],
          group: ['age'],
          subQuery,
          minifyAliases: true,
        });
        const sql = localSequelize.queryGenerator.selectQuery(Task.table, options, Task);

        return /GROUP BY .(\w+)/.exec(sql)?.[1];
      };

      expect(getGroup(true)).to.equal('_0');
      expect(getGroup(false)).to.equal('age');
    });

    it('orders by the column of an association when a minified alias has the same name', () => {
      const localSequelize = createSequelizeInstance({ minifyAliases: true });
      const Task = localSequelize.define(
        'Task',
        { prio: DataTypes.INTEGER },
        { timestamps: false },
      );
      const User = localSequelize.define('User', { age: DataTypes.INTEGER }, { timestamps: false });
      const association = Task.belongsTo(User, { as: 'user', foreignKey: 'userId' });

      for (const subQuery of [true, false]) {
        const options = _validateIncludedElements({
          model: Task,
          attributes: ['id', 'userId', [fn('ABS', col('prio')), 'age']],
          include: [{ association, attributes: [] }],
          order: [[association, col('age'), 'ASC']],
          limit: 2,
          subQuery,
          minifyAliases: true,
        });
        const sql = localSequelize.queryGenerator.selectQuery(Task.table, options, Task);
        const quote = (name: string) => localSequelize.queryGenerator.quoteIdentifiers(name);

        expect(sql).to.include(`ORDER BY ${quote('user.age')} ASC`);
      }
    });

    it('uses the minified table alias in expressions of included attributes', () => {
      const localSequelize = createSequelizeInstance({ minifyAliases: true });
      const Task = localSequelize.define('Task', {}, { timestamps: false });
      const User = localSequelize.define('User', {}, { timestamps: false });
      const longAlias = 'a'.repeat(257);
      const aliases = [`${longAlias}1`, `${longAlias}2`];

      const include = aliases.map(as => ({
        association: Task.belongsTo(User, { as, foreignKey: 'userId' }),
        attributes: [[fn('ABS', sqlTag.attribute(`$${as}.id$`)), 'copy']] as any,
      }));

      const options = _validateIncludedElements({
        model: Task,
        attributes: ['id'],
        include,
        minifyAliases: true,
      });

      const sql = localSequelize.queryGenerator.selectQuery(Task.table, options, Task);

      const minifies = maxTableAliasLength < longAlias.length;
      const [first, second] = minifies ? ['%0', '%1'] : aliases;
      expectsql(sql, {
        default: `
          SELECT [Task].[id],
            [${first}].[id] AS [_0], ABS([${first}].[id]) AS [_1],
            [${second}].[id] AS [_2], ABS([${second}].[id]) AS [_3]
          FROM [Tasks] AS [Task]
          LEFT OUTER JOIN [Users] AS [${first}] ON [Task].[userId] = [${first}].[id]
          LEFT OUTER JOIN [Users] AS [${second}] ON [Task].[userId] = [${second}].[id];`,
        oracle: `
          SELECT "Task"."id",
            "${first}"."id" AS "_0", ABS("${first}"."id") AS "_1",
            "${second}"."id" AS "_2", ABS("${second}"."id") AS "_3"
          FROM "Tasks" "Task"
          LEFT OUTER JOIN "Users" "${first}" ON "Task"."userId" = "${first}"."id"
          LEFT OUTER JOIN "Users" "${second}" ON "Task"."userId" = "${second}"."id";`,
      });
    });

    it('minifies references to selected aliases', () => {
      const { Project } = vars;

      const sql = sequelize.queryGenerator.selectQuery(
        Project.table,
        {
          model: Project,
          attributes: [[fn('SUM', col('duration')), 'total']],
          group: [col('total')],
          having: where(col('total'), Op.gt, 1),
          order: [
            [col('total'), 'DESC'],
            sqlTag.identifier('total'),
            fn('ABS', col('total')),
            fn('ABS', col('duration')),
          ],
          minifyAliases: true,
        },
        Project,
      );

      expectsql(sql, {
        default:
          'SELECT SUM([duration]) AS [_0] FROM [Projects] AS [Project] GROUP BY [_0] HAVING [_0] > 1 ORDER BY [_0] DESC, [_0], ABS([_0]), ABS([duration]);',
        oracle:
          'SELECT SUM("duration") AS "_0" FROM "Projects" "Project" GROUP BY "_0" HAVING "_0" > 1 ORDER BY "_0" DESC, "_0", ABS("_0"), ABS("duration");',
      });
    });

    it('does not minify columns that have the same name as a selected alias', () => {
      const { Project } = vars;

      const sql = sequelize.queryGenerator.selectQuery(
        Project.table,
        {
          model: Project,
          attributes: [[fn('SIGN', col('duration')), 'duration']],
          where: where(col('duration'), Op.gt, 1),
          group: [col('duration')],
          order: [col('duration'), fn('ABS', col('duration'))],
          minifyAliases: true,
        },
        Project,
      );

      expectsql(sql, {
        default:
          'SELECT SIGN([duration]) AS [_0] FROM [Projects] AS [Project] WHERE [duration] > 1 GROUP BY [duration] ORDER BY [_0], ABS([duration]);',
        oracle:
          'SELECT SIGN("duration") AS "_0" FROM "Projects" "Project" WHERE "duration" > 1 GROUP BY "duration" ORDER BY "_0", ABS("duration");',
      });
    });

    it('does not minify qualified columns that have the same name as a selected alias', () => {
      const { Project } = vars;

      const sql = sequelize.queryGenerator.selectQuery(
        Project.table,
        {
          model: Project,
          attributes: [[fn('ABS', col('duration')), 'Project.duration']],
          order: [col('Project.duration'), sqlTag.identifier('Project.duration')],
          minifyAliases: true,
        },
        Project,
      );

      expectsql(sql, {
        default:
          'SELECT ABS([duration]) AS [_0] FROM [Projects] AS [Project] ORDER BY [Project].[duration], [_0];',
        oracle:
          'SELECT ABS("duration") AS "_0" FROM "Projects" "Project" ORDER BY "Project"."duration", "_0";',
      });
    });

    if (maxTableAliasLength < Number.MAX_SAFE_INTEGER) {
      it('does not minify a table alias at the dialect limit', () => {
        const sql = selectWithAliasOfLength(maxTableAliasLength);

        expect(sql).to.include('a'.repeat(maxTableAliasLength));
        expect(sql).to.not.include('%0');
      });

      it('minifies a table alias one character over the dialect limit', () => {
        const sql = selectWithAliasOfLength(maxTableAliasLength + 1);

        expect(sql).to.not.include('a'.repeat(maxTableAliasLength + 1));
        expect(sql).to.include('%0');
      });
    } else {
      it('never minifies table aliases when the dialect has no limit', () => {
        const sql = selectWithAliasOfLength(1000);

        expect(sql).to.include('a'.repeat(1000));
        expect(sql).to.not.include('%0');
      });
    }
  });

  describe('optimizer hints', () => {
    it('max execution time hint', () => {
      const { User } = vars;

      const notSupportedError = new Error(
        `The maxExecutionTimeMs option is not supported by ${dialectName}`,
      );

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.tableName,
            {
              model: User,
              attributes: ['id'],
              maxExecutionTimeHintMs: 1000,
            },
            User,
          ),
        {
          default: notSupportedError,
          mysql: 'SELECT /*+ MAX_EXECUTION_TIME(1000) */ `id` FROM `Users` AS `User`;',
        },
      );
    });
  });

  describe('index hints', () => {
    it('should add an index hint', () => {
      const { User } = vars;

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.table,
            {
              model: User,
              attributes: ['id'],
              indexHints: [{ type: IndexHints.FORCE, values: ['index_project_on_name'] }],
            },
            User,
          ),
        {
          default: buildInvalidOptionReceivedError('quoteTable', sequelize.dialect.name, [
            'indexHints',
          ]),
          'mariadb mysql snowflake':
            'SELECT [id] FROM [Users] AS [User] FORCE INDEX ([index_project_on_name]);',
        },
      );
    });

    it('should add an index hint with multiple values', () => {
      const { User } = vars;

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.table,
            {
              model: User,
              attributes: ['id'],
              indexHints: [
                {
                  type: IndexHints.IGNORE,
                  values: ['index_project_on_name', 'index_project_on_name_and_foo'],
                },
              ],
            },
            User,
          ),
        {
          default: buildInvalidOptionReceivedError('quoteTable', sequelize.dialect.name, [
            'indexHints',
          ]),
          'mariadb mysql snowflake':
            'SELECT [id] FROM [Users] AS [User] IGNORE INDEX ([index_project_on_name],[index_project_on_name_and_foo]);',
        },
      );
    });

    it('should support index hints on queries with associations', () => {
      const { User } = vars;

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.table,
            {
              model: User,
              attributes: ['id'],
              indexHints: [{ type: IndexHints.FORCE, values: ['index_project_on_name'] }],
              include: _validateIncludedElements({
                model: User,
                include: [
                  {
                    association: User.associations.projects,
                    attributes: ['id'],
                  },
                ],
              }).include,
            },
            User,
          ),
        {
          default: buildInvalidOptionReceivedError('quoteTable', sequelize.dialect.name, [
            'indexHints',
          ]),
          'mariadb mysql snowflake':
            'SELECT [User].[id], [projects].[id] AS [projects.id] FROM [Users] AS [User] FORCE INDEX ([index_project_on_name]) LEFT OUTER JOIN [Projects] AS [projects] ON [User].[id] = [projects].[userId];',
        },
      );
    });

    it('should not apply the root index hint to a wrapped optional include join', () => {
      if (!sequelize.dialect.supports.indexHints) {
        return;
      }

      const nestedSequelize = createSequelizeInstance();

      interface NWrapComment extends Model<
        InferAttributes<NWrapComment>,
        InferCreationAttributes<NWrapComment>
      > {
        id: CreationOptional<number>;
        postId: number | null;
      }
      const Comment = nestedSequelize.define<NWrapComment>(
        'WrapComment',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          postId: DataTypes.INTEGER,
        },
        { timestamps: false },
      );

      interface NWrapPost extends Model<
        InferAttributes<NWrapPost>,
        InferCreationAttributes<NWrapPost>
      > {
        id: CreationOptional<number>;
      }
      const Post = nestedSequelize.define<NWrapPost>(
        'WrapPost',
        { id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true } },
        { timestamps: false },
      );

      interface NWrapFootnote extends Model<
        InferAttributes<NWrapFootnote>,
        InferCreationAttributes<NWrapFootnote>
      > {
        id: CreationOptional<number>;
        postId: number | null;
      }
      const Footnote = nestedSequelize.define<NWrapFootnote>(
        'WrapFootnote',
        {
          id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
          postId: DataTypes.INTEGER,
        },
        { timestamps: false },
      );

      Comment.belongsTo(Post, { as: 'post', foreignKey: 'postId' });
      Post.hasMany(Footnote, { as: 'footnotes', foreignKey: 'postId' });

      const validated = _validateIncludedElements({
        model: Comment,
        limit: 1,
        include: [
          {
            association: Comment.associations.post,
            required: false,
            include: [{ association: Post.associations.footnotes, required: true }],
          },
        ],
      });

      expect(validated.include[0].subQuery).to.equal(true);
      expect(validated.include[0].include[0].subQuery).to.equal(false);

      const sql = nestedSequelize.queryGenerator.selectQuery(
        Comment.table,
        {
          model: Comment,
          attributes: ['id'],
          limit: 1,
          subQuery: true,
          indexHints: [{ type: IndexHints.FORCE, values: ['idx_comment_post'] }],
          include: validated.include,
        },
        Comment,
      );

      expect(sql.match(/FORCE INDEX/g)).to.have.length(1);
      expect(sql).to.include('FORCE INDEX');
    });

    it('should throw an error if an index hint if the type is not valid', () => {
      const { User } = vars;

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.table,
            {
              model: User,
              attributes: ['id'],
              // @ts-expect-error -- we are testing invalid values
              indexHints: [{ type: 'INVALID', values: ['index_project_on_name'] }],
            },
            User,
          ),
        {
          default: buildInvalidOptionReceivedError('quoteTable', sequelize.dialect.name, [
            'indexHints',
          ]),
          'mariadb mysql snowflake': new Error(
            `The index hint type "INVALID" is invalid or not supported by dialect "${sequelize.dialect.name}".`,
          ),
        },
      );
    });
  });

  describe('table hints', () => {
    it('support an array of table hints', () => {
      const { User } = vars;

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.table,
            {
              model: User,
              attributes: ['id'],
              tableHints: [TableHints.UPDLOCK, TableHints.PAGLOCK],
            },
            User,
          ),
        {
          default: buildInvalidOptionReceivedError('quoteTable', sequelize.dialect.name, [
            'tableHints',
          ]),
          mssql: `SELECT [id] FROM [Users] AS [User] WITH (UPDLOCK, PAGLOCK);`,
        },
      );
    });

    it('should be able to use table hints on joins', () => {
      const { User } = vars;

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.table,
            {
              model: User,
              attributes: ['id'],
              tableHints: [TableHints.NOLOCK],
              include: _validateIncludedElements({
                model: User,
                include: [
                  {
                    association: User.associations.projects,
                    attributes: ['id'],
                  },
                ],
              }).include,
            },
            User,
          ),
        {
          default: buildInvalidOptionReceivedError('quoteTable', sequelize.dialect.name, [
            'tableHints',
          ]),
          mssql: `SELECT [User].[id], [projects].[id] AS [projects.id] FROM [Users] AS [User] WITH (NOLOCK) LEFT OUTER JOIN [Projects] AS [projects] WITH (NOLOCK) ON [User].[id] = [projects].[userId];`,
        },
      );
    });

    it('should be able to use separate table hints on joins', () => {
      const { User } = vars;

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.table,
            {
              model: User,
              attributes: ['id'],
              tableHints: [TableHints.NOLOCK],
              include: _validateIncludedElements({
                model: User,
                include: [
                  {
                    association: User.associations.projects,
                    attributes: ['id'],
                    tableHints: [TableHints.READPAST],
                  },
                ],
              }).include,
            },
            User,
          ),
        {
          default: buildInvalidOptionReceivedError('quoteTable', sequelize.dialect.name, [
            'tableHints',
          ]),
          mssql: `SELECT [User].[id], [projects].[id] AS [projects.id] FROM [Users] AS [User] WITH (NOLOCK) LEFT OUTER JOIN [Projects] AS [projects] WITH (READPAST) ON [User].[id] = [projects].[userId];`,
        },
      );
    });

    it('should throw an error if a table hint if the type is not valid', () => {
      const { User } = vars;

      expectsql(
        () =>
          queryGenerator.selectQuery(
            User.table,
            {
              model: User,
              attributes: ['id'],
              // @ts-expect-error -- we are testing invalid values
              tableHints: ['INVALID'],
            },
            User,
          ),
        {
          default: buildInvalidOptionReceivedError('quoteTable', sequelize.dialect.name, [
            'tableHints',
          ]),
          mssql: new Error(
            `The table hint "INVALID" is invalid or not supported by dialect "${sequelize.dialect.name}".`,
          ),
        },
      );
    });
  });
});
