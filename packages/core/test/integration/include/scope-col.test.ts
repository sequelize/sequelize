import type {
  CreationOptional,
  IncludeOptions,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
  WhereOptions,
} from '@sequelize/core';
import { DataTypes, Model, Op, sql } from '@sequelize/core';
import {
  Attribute,
  BelongsTo,
  HasMany,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

describe('column references to the scope owner in the "on" of a scope include', () => {
  setResetMode('destroy');

  const vars = beforeAll2(async () => {
    @Table({ modelName: 'bar', timestamps: false })
    class Bar extends Model<InferAttributes<Bar>, InferCreationAttributes<Bar>> {
      @Attribute(DataTypes.STRING)
      @PrimaryKey
      declare name: string;

      @Attribute(DataTypes.STRING)
      declare name2: string;
    }

    @Table({ modelName: 'note', timestamps: false, scopes: { limited: { limit: 1 } } })
    class Note extends Model<InferAttributes<Note>, InferCreationAttributes<Note>> {
      @Attribute(DataTypes.STRING)
      @PrimaryKey
      declare name: string;

      declare fooName: CreationOptional<string | null>;
      declare foo?: NonAttribute<Foo | null>;
    }

    @Table({ modelName: 'foo', timestamps: false })
    class Foo extends Model<InferAttributes<Foo>, InferCreationAttributes<Foo>> {
      @Attribute(DataTypes.STRING)
      @PrimaryKey
      declare name: string;

      @Attribute(DataTypes.STRING)
      declare name2: string;

      @BelongsTo(() => Bar, 'barName')
      declare bar?: NonAttribute<Bar | null>;

      @HasMany(() => Note, 'fooName')
      declare notes?: NonAttribute<Note[]>;

      declare barName: CreationOptional<string | null>;
      declare bazName: CreationOptional<string | null>;
    }

    @Table({ modelName: 'baz', timestamps: false })
    class Baz extends Model<InferAttributes<Baz>, InferCreationAttributes<Baz>> {
      @Attribute(DataTypes.STRING)
      @PrimaryKey
      declare name: string;

      @HasMany(() => Foo, 'bazName')
      declare foos?: NonAttribute<Foo[]>;

      declare quxName: CreationOptional<string | null>;
    }

    @Table({ modelName: 'qux', timestamps: false })
    class Qux extends Model<InferAttributes<Qux>, InferCreationAttributes<Qux>> {
      @Attribute(DataTypes.STRING)
      @PrimaryKey
      declare name: string;

      @HasMany(() => Baz, 'quxName')
      declare bazs?: NonAttribute<Baz[]>;
    }

    sequelize.addModels([Bar, Note, Foo, Baz, Qux]);
    await sequelize.sync({ force: true });

    return { Bar, Note, Foo, Baz, Qux };
  });

  beforeEach(async () => {
    const { Bar, Note, Foo, Baz, Qux } = vars;

    await Qux.create({ name: 'qux' });
    await Baz.create({ name: 'baz', quxName: 'qux' });
    await Bar.bulkCreate([
      { name: 'bar1', name2: 'match' },
      { name: 'bar2', name2: 'other' },
    ]);
    await Foo.create({ name: 'foo', name2: 'match', bazName: 'baz' });
    await Note.create({ name: 'note', fooName: 'foo' });
  });

  function scopeFoo(on: WhereOptions, scopeOptions?: Pick<IncludeOptions, 'limit' | 'separate'>) {
    vars.Foo.addScope(
      'withBar',
      { ...scopeOptions, include: [{ association: 'bar', on }] },
      { override: true },
    );

    return vars.Foo.withScope('withBar');
  }

  for (const [label, on] of Object.entries<WhereOptions>({
    'Op.col': { name2: { [Op.col]: 'foo.name2' } },
    'sql.col': { name2: sql.col('foo.name2') },
    'sql.where': sql.where(sql.col('foo.name2'), Op.eq, sql.attribute('name2')),
  })) {
    describe(label, () => {
      it('resolves when the scope owner is the queried model', async () => {
        const foo = await scopeFoo(on).findOne({ rejectOnEmpty: true });

        expect(foo.bar?.name).to.equal('bar1');
      });

      for (const [description, includeOptions, scopeOptions] of [
        ['is included', {}, {}],
        ['is included with separate', { separate: true }, {}],
        ['is included with a limit', { limit: 1 }, {}],
        ['is included and its scope sets separate', {}, { separate: true }],
        ['is included and its scope sets a limit', {}, { limit: 1 }],
        ['is included without the limit its scope sets', { limit: null }, { limit: 1 }],
      ] as const) {
        it(`resolves when the scope owner ${description}`, async () => {
          const baz = await vars.Baz.findOne({
            include: [{ model: scopeFoo(on, scopeOptions), as: 'foos', ...includeOptions }],
            rejectOnEmpty: true,
          });

          expect(baz.foos?.[0].bar?.name).to.equal('bar1');
        });
      }

      for (const [description, parentOptions] of [
        ['a joined include', {}],
        ['a separate include', { separate: true }],
        ['an include with a limit', { limit: 1 }],
      ] as const) {
        it(`resolves when the scope owner is included below ${description}`, async () => {
          const qux = await vars.Qux.findOne({
            include: [
              {
                association: 'bazs',
                include: [{ model: scopeFoo(on), as: 'foos' }],
                ...parentOptions,
              },
            ],
            rejectOnEmpty: true,
          });

          expect(qux.bazs?.[0].foos?.[0].bar?.name).to.equal('bar1');
        });
      }
    });
  }

  function scopeFooNotes(notesOptions: Omit<IncludeOptions, 'association'>) {
    vars.Foo.addScope(
      'withNotes',
      { include: [{ association: 'notes', ...notesOptions }] },
      { override: true },
    );

    return vars.Foo.withScope('withNotes');
  }

  for (const [description, scopeOptions, callerOptions] of [
    ['with separate', { separate: true }, {}],
    ['with a limit', { limit: 1 }, {}],
    ['made separate by the caller', {}, { separate: true }],
    ['limited by the caller', {}, { limit: 1 }],
  ] as const) {
    it(`keeps references below a scope include ${description}`, async () => {
      const Foo = scopeFooNotes({
        ...scopeOptions,
        include: [{ association: 'foo', on: sql.where(sql.col('foo.name2'), Op.eq, 'match') }],
      });

      const baz = await vars.Baz.findOne({
        include: [
          { model: Foo, as: 'foos', include: [{ association: 'notes', ...callerOptions }] },
        ],
        rejectOnEmpty: true,
      });

      expect(baz.foos?.[0].notes?.[0].foo?.name).to.equal('foo');
    });
  }

  for (const source of ['scope', 'caller']) {
    it(`keeps references below a scope include limited by the scope of the model the ${source} passes`, async () => {
      const { Baz, Foo, Note } = vars;
      const notes = { model: Note.withScope('limited'), as: 'notes' };
      const foo = { association: 'foo', on: sql.where(sql.col('foo.name2'), Op.eq, 'match') };

      Foo.addScope(
        'withNotes',
        {
          include: [
            source === 'scope'
              ? { ...notes, include: [foo] }
              : { association: 'notes', include: [foo] },
          ],
        },
        { override: true },
      );

      const baz = await Baz.findOne({
        include: [
          {
            model: Foo.withScope('withNotes'),
            as: 'foos',
            include: source === 'caller' ? [notes] : [],
          },
        ],
        rejectOnEmpty: true,
      });

      expect(baz.foos?.[0].notes?.[0].foo?.name).to.equal('foo');
    });
  }

  for (const [description, scopeOptions, callerOptions] of [
    ['separate', { separate: true }, { separate: false }],
    ['limit', { limit: 1 }, { limit: null }],
  ] as const) {
    it(`resolves in a scope include when the caller clears its ${description}`, async () => {
      const Foo = scopeFooNotes({ ...scopeOptions, on: { fooName: sql.col('foo.name') } });

      const baz = await vars.Baz.findOne({
        include: [
          { model: Foo, as: 'foos', include: [{ association: 'notes', ...callerOptions }] },
        ],
        rejectOnEmpty: true,
      });

      expect(baz.foos?.[0].notes?.[0].name).to.equal('note');
    });
  }
});
