import { DataTypes } from '@sequelize/core';
import type { PostgresQueryGenerator } from '@sequelize/postgres';
import { expect } from 'chai';
import { beforeAll2, expectsql, sequelize } from '../../../support.js';

const queryGenerator = sequelize.dialect.queryGenerator as PostgresQueryGenerator;

describe('PostgresQueryGenerator', () => {
  if (sequelize.dialect.name !== 'postgres') {
    return;
  }

  const vars = beforeAll2(() => {
    const FooUser = sequelize.define(
      'user',
      {
        mood: DataTypes.ENUM('happy', 'sad'),
      },
      {
        schema: 'foo',
      },
    );

    const PublicUser = sequelize.define('user', {
      mood: {
        type: DataTypes.ENUM('happy', 'sad'),
        columnName: 'theirMood',
      },
    });

    return { FooUser, PublicUser };
  });

  describe('pgEnumName', () => {
    it('does not add schema when options: { schema: false }', () => {
      const { FooUser, PublicUser } = vars;

      expect(queryGenerator.pgEnumName(PublicUser.table, 'mood', { schema: false })).to.equal(
        '"enum_users_mood"',
      );
      expect(queryGenerator.pgEnumName(FooUser.table, 'theirMood', { schema: false })).to.equal(
        '"enum_users_theirMood"',
      );
    });

    it('properly quotes both the schema and the enum name', () => {
      const { FooUser, PublicUser } = vars;

      expect(queryGenerator.pgEnumName(PublicUser.table, 'mood')).to.equal(
        '"public"."enum_users_mood"',
      );
      expect(queryGenerator.pgEnumName(FooUser.table, 'theirMood')).to.equal(
        '"foo"."enum_users_theirMood"',
      );
    });

    it('does not escape the enum name when options: { noEscape: true }', () => {
      const { FooUser, PublicUser } = vars;

      expect(queryGenerator.pgEnumName(PublicUser.table, 'mood', { noEscape: true })).to.equal(
        'enum_users_mood',
      );
      expect(queryGenerator.pgEnumName(FooUser.table, 'theirMood', { noEscape: true })).to.equal(
        'enum_users_theirMood',
      );
    });
  });

  describe('pgEnum', () => {
    it('uses schema #3171', () => {
      const { FooUser } = vars;

      expectsql(queryGenerator.pgEnum(FooUser.table, 'mood', FooUser.getAttributes().mood.type), {
        postgres: `DO 'BEGIN CREATE TYPE "foo"."enum_users_mood" AS ENUM(''happy'', ''sad''); EXCEPTION WHEN duplicate_object THEN null; END';`,
      });
    });

    it('does add schema when public', () => {
      const { PublicUser } = vars;

      expectsql(
        queryGenerator.pgEnum(PublicUser.table, 'theirMood', PublicUser.getAttributes().mood.type),
        {
          postgres: `DO 'BEGIN CREATE TYPE "public"."enum_users_theirMood" AS ENUM(''happy'', ''sad''); EXCEPTION WHEN duplicate_object THEN null; END';`,
        },
      );
    });
  });

  describe('pgEnumAdd', () => {
    it('creates alter type with exists', () => {
      const { PublicUser } = vars;

      expectsql(queryGenerator.pgEnumAdd(PublicUser.table, 'mood', 'neutral', { after: 'happy' }), {
        postgres:
          'ALTER TYPE "public"."enum_users_mood" ADD VALUE IF NOT EXISTS \'neutral\' AFTER \'happy\'',
      });
    });
  });

  describe('pgListEnums', () => {
    it('works with schema #3563', () => {
      const { FooUser } = vars;

      expectsql(queryGenerator.pgListEnums(FooUser.table, 'mood'), {
        postgres: `SELECT t.typname enum_name, COALESCE(array_agg(e.enumlabel ORDER BY enumsortorder) FILTER (WHERE e.enumlabel IS NOT NULL), ARRAY[]::text[]) enum_value
                   FROM pg_type t
                          LEFT JOIN pg_enum e ON t.oid = e.enumtypid
                          JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
                   WHERE n.nspname = 'foo' AND t.typtype = 'e'
                     AND t.typname='enum_users_mood'
                   GROUP BY 1`,
      });
    });

    it('uses the default schema if no options given', () => {
      expectsql(queryGenerator.pgListEnums(), {
        postgres: `SELECT t.typname enum_name, COALESCE(array_agg(e.enumlabel ORDER BY enumsortorder) FILTER (WHERE e.enumlabel IS NOT NULL), ARRAY[]::text[]) enum_value
                   FROM pg_type t
                          LEFT JOIN pg_enum e ON t.oid = e.enumtypid
                          JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
                   WHERE n.nspname = 'public' AND t.typtype = 'e'
                   GROUP BY 1`,
      });
    });

    it('is not vulnerable to sql injection', () => {
      expectsql(
        queryGenerator.pgListEnums({ tableName: `ta'"ble`, schema: `sche'"ma` }, `attri'"bute`),
        {
          postgres: `SELECT t.typname enum_name, COALESCE(array_agg(e.enumlabel ORDER BY enumsortorder) FILTER (WHERE e.enumlabel IS NOT NULL), ARRAY[]::text[]) enum_value
                   FROM pg_type t
                          LEFT JOIN pg_enum e ON t.oid = e.enumtypid
                          JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
                   WHERE n.nspname = 'sche''"ma' AND t.typtype = 'e'
                     AND t.typname='enum_ta''"ble_attri''"bute'
                   GROUP BY 1`,
        },
      );
    });
  });
});
