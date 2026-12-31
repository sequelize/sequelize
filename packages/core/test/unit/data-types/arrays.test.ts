import { DataTypes, ValidationErrorItem } from '@sequelize/core';
import { expect } from 'chai';
import assert from 'node:assert';
import sinon from 'sinon';
import { allowDeprecationsInSuite, expectsql, sequelize } from '../../support.js';
import { testDataTypeSql } from './_utils.js';

const { dialect, queryGenerator } = sequelize;

describe('DataTypes.ARRAY', () => {
  allowDeprecationsInSuite(['SEQUELIZE0014']);

  const unsupportedError = new Error(
    `${dialect.name} does not support the ARRAY data type.\nSee https://sequelize.org/docs/v7/models/data-types/ for a list of supported data types.`,
  );

  testDataTypeSql('ARRAY(VARCHAR)', DataTypes.ARRAY(DataTypes.STRING), {
    default: unsupportedError,
    postgres: 'VARCHAR(255)[]',
  });

  testDataTypeSql('ARRAY(VARCHAR(100))', DataTypes.ARRAY(DataTypes.STRING(100)), {
    default: unsupportedError,
    postgres: 'VARCHAR(100)[]',
  });

  testDataTypeSql('ARRAY(INTEGER)', DataTypes.ARRAY(DataTypes.INTEGER), {
    default: unsupportedError,
    postgres: 'INTEGER[]',
  });

  testDataTypeSql('ARRAY(HSTORE)', DataTypes.ARRAY(DataTypes.HSTORE), {
    default: unsupportedError,
    postgres: 'HSTORE[]',
  });

  testDataTypeSql(
    'ARRAY(ARRAY(VARCHAR(255)))',
    DataTypes.ARRAY(DataTypes.ARRAY(DataTypes.STRING)),
    {
      default: unsupportedError,
      postgres: 'VARCHAR(255)[][]',
    },
  );

  testDataTypeSql('ARRAY(TEXT)', DataTypes.ARRAY(DataTypes.TEXT), {
    default: unsupportedError,
    postgres: 'TEXT[]',
  });

  testDataTypeSql('ARRAY(DATE)', DataTypes.ARRAY(DataTypes.DATE), {
    default: unsupportedError,
    postgres: 'TIMESTAMP WITH TIME ZONE[]',
  });

  testDataTypeSql('ARRAY(BOOLEAN)', DataTypes.ARRAY(DataTypes.BOOLEAN), {
    default: unsupportedError,
    postgres: 'BOOLEAN[]',
  });

  testDataTypeSql('ARRAY(DECIMAL)', DataTypes.ARRAY(DataTypes.DECIMAL), {
    default: unsupportedError,
    postgres: 'DECIMAL[]',
  });

  testDataTypeSql('ARRAY(DECIMAL(6, 4))', DataTypes.ARRAY(DataTypes.DECIMAL(6, 4)), {
    default: unsupportedError,
    postgres: 'DECIMAL(6, 4)[]',
  });

  testDataTypeSql('ARRAY(DOUBLE)', DataTypes.ARRAY(DataTypes.DOUBLE), {
    default: unsupportedError,
    postgres: 'DOUBLE PRECISION[]',
  });

  testDataTypeSql('ARRAY(REAL))', DataTypes.ARRAY(DataTypes.REAL), {
    default: unsupportedError,
    postgres: 'REAL[]',
  });

  testDataTypeSql('ARRAY(JSON)', DataTypes.ARRAY(DataTypes.JSON), {
    default: unsupportedError,
    postgres: 'JSON[]',
  });

  testDataTypeSql('ARRAY(JSONB)', DataTypes.ARRAY(DataTypes.JSONB), {
    default: unsupportedError,
    postgres: 'JSONB[]',
  });

  testDataTypeSql('ARRAY(CITEXT)', DataTypes.ARRAY(DataTypes.CITEXT), {
    default: unsupportedError,
    postgres: 'CITEXT[]',
  });

  testDataTypeSql('ARRAY(UUID)', DataTypes.ARRAY(DataTypes.UUID), {
    default: unsupportedError,
    postgres: 'UUID[]',
  });

  it('raises an error if no values are defined', () => {
    expect(() => {
      sequelize.define('omnomnom', {
        bla: { type: DataTypes.ARRAY },
      });
    }).to.throwWithCause(Error, 'ARRAY is missing type definition for its values.');
  });

  describe('validate', () => {
    if (!dialect.supports.dataTypes.ARRAY) {
      return;
    }

    describe('validate', () => {
      it('should throw an error if `value` is invalid', () => {
        const type = DataTypes.ARRAY(DataTypes.INTEGER);

        expect(() => {
          type.validate('foobar');
        }).to.throw(ValidationErrorItem, `'foobar' is not a valid array`);
      });

      it('should not throw if `value` is an array', () => {
        const type = DataTypes.ARRAY(DataTypes.STRING);

        expect(() => type.validate(['foo', 'bar'])).not.to.throw();
      });
    });
  });

  describe('escape', () => {
    if (!dialect.supports.dataTypes.ARRAY) {
      return;
    }

    it('does not not add cast to array of TEXT', () => {
      expectsql(queryGenerator.escape(['foo', 'bar'], { type: DataTypes.ARRAY(DataTypes.TEXT) }), {
        postgres: `ARRAY['foo','bar']`,
      });
    });

    // Regression test for https://github.com/sequelize/sequelize/issues/16391
    it('adds cast to array of VARCHAR', () => {
      expectsql(
        queryGenerator.escape(['foo', 'bar'], { type: DataTypes.ARRAY(DataTypes.STRING(64)) }),
        {
          postgres: `ARRAY['foo','bar']::VARCHAR(64)[]`,
        },
      );
    });

    it('escapes array of JSON', () => {
      expectsql(
        queryGenerator.escape([{ some: 'nested', more: { nested: true }, answer: 42 }, 43, 'joe'], {
          type: DataTypes.ARRAY(DataTypes.JSON),
        }),
        {
          postgres:
            'ARRAY[\'{"some":"nested","more":{"nested":true},"answer":42}\',\'43\',\'"joe"\']::JSON[]',
        },
      );
    });

    if (dialect.supports.dataTypes.JSONB) {
      it('escapes array of JSONB', () => {
        expectsql(
          queryGenerator.escape(
            [{ some: 'nested', more: { nested: true }, answer: 42 }, 43, 'joe'],
            { type: DataTypes.ARRAY(DataTypes.JSONB) },
          ),
          {
            postgres:
              'ARRAY[\'{"some":"nested","more":{"nested":true},"answer":42}\',\'43\',\'"joe"\']::JSONB[]',
          },
        );
      });
    }

    // Regression test for https://github.com/sequelize/sequelize/issues/11748
    // Empty arrays cannot be bound as parameters (the driver has no element type information).
    // getBindParamSql must emit a typed empty array literal instead.
    it('emits typed empty array literal for empty INTEGER array', () => {
      expectsql(
        queryGenerator.escape([], {
          type: DataTypes.ARRAY(DataTypes.INTEGER),
          bindParam: () => '$1',
        }),
        {
          postgres: `'{}'::INTEGER[]`,
        },
      );
    });

    it('emits typed empty array literal for empty STRING array', () => {
      expectsql(
        queryGenerator.escape([], {
          type: DataTypes.ARRAY(DataTypes.STRING),
          bindParam: () => '$1',
        }),
        {
          postgres: `'{}'::VARCHAR(255)[]`,
        },
      );
    });

    it('emits typed empty array literal for empty JSONB array', () => {
      expectsql(
        queryGenerator.escape([], {
          type: DataTypes.ARRAY(DataTypes.JSONB),
          bindParam: () => '$1',
        }),
        {
          postgres: `'{}'::JSONB[]`,
        },
      );
    });
  });

  // Regression tests for https://github.com/sequelize/sequelize/issues/15860
  describe('usage context', () => {
    if (!dialect.supports.dataTypes.ARRAY) {
      return;
    }

    afterEach(() => {
      sinon.restore();
    });

    it('attaches a copy of its element type, not the instance it shares with the ARRAY it was copied from', () => {
      const User = sequelize.define('User', {});
      const usageContext = { model: User, attributeName: 'tags', sequelize };

      const source = sequelize.normalizeDataType(
        DataTypes.ARRAY(DataTypes.ARRAY(DataTypes.STRING)),
      );
      assert(source instanceof DataTypes.ARRAY);

      const copy = source.withUsageContext(usageContext);

      let sourceType: unknown = source;
      let copyType: unknown = copy;
      while (sourceType instanceof DataTypes.ABSTRACT && copyType instanceof DataTypes.ABSTRACT) {
        expect(copyType).not.to.eq(sourceType);
        expect(copyType.usageContext).to.deep.eq(usageContext);
        expect(sourceType.usageContext).to.eq(undefined);

        sourceType = sourceType instanceof DataTypes.ARRAY ? sourceType.options.type : null;
        copyType = copyType instanceof DataTypes.ARRAY ? copyType.options.type : null;
      }

      // the copies of the element types still belong to the dialect
      expectsql(copy.escape([['a']]), {
        postgres: `ARRAY[ARRAY['a']::VARCHAR(255)[]]::VARCHAR(255)[][]`,
      });
    });

    it('can be used by more than one model', () => {
      const type = DataTypes.ARRAY(DataTypes.STRING);

      const User = sequelize.define('User', { tags: type });
      const Project = sequelize.define('Project', { tags: type });

      for (const model of [User, Project]) {
        const attributeType = model.modelDefinition.attributes.getOrThrow('tags').type;
        assert(attributeType instanceof DataTypes.ARRAY);
        assert(attributeType.options.type instanceof DataTypes.STRING);

        expect(attributeType.usageContext).to.have.property('model', model);
        expect(attributeType.options.type.usageContext).to.have.property('model', model);
      }
    });

    it('can be used by more than one column', async () => {
      const stub = sinon.stub(sequelize, 'queryRaw');
      const type = DataTypes.ARRAY(DataTypes.STRING);

      await sequelize.queryInterface.addColumn('users', 'tags', type);
      await sequelize.queryInterface.addColumn('projects', 'tags', type);

      expect(stub.callCount).to.eq(2);
      expectsql(stub.getCall(1).args[0], {
        postgres: 'ALTER TABLE "projects" ADD COLUMN "tags" VARCHAR(255)[];',
      });
    });
  });
});
