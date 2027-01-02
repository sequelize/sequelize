import { MinifiedAliases } from '@sequelize/core/_non-semver-use-at-your-own-risk_/abstract-dialect/minified-aliases.js';
import { expect } from 'chai';

describe('MinifiedAliases', () => {
  describe('columns', () => {
    it('creates one short alias per table and column', () => {
      const aliases = new MinifiedAliases(10);

      expect(aliases.addColumn('User', 'name')).to.equal('_0');
      expect(aliases.addColumn('User', 'age')).to.equal('_1');
      expect(aliases.addColumn('Task', 'name')).to.equal('_2');
      expect(aliases.addColumn('User', 'name')).to.equal('_0');
      expect([...aliases.originalColumnAliases]).to.deep.equal([
        ['_0', 'name'],
        ['_1', 'age'],
        ['_2', 'name'],
      ]);
    });

    it('does not confuse tables and columns whose combined names are equal', () => {
      const aliases = new MinifiedAliases(10);
      aliases.addColumn('User', 'sAge');

      expect(aliases.getColumn('Users', 'Age')).to.equal(undefined);
    });

    it('supports columns without a table alias', () => {
      const aliases = new MinifiedAliases(10);
      aliases.addColumn(null, 'name');

      expect(aliases.getColumn(undefined, 'name')).to.equal('_0');
    });

    it('does not shorten the aliases that order grouped limits', () => {
      const aliases = new MinifiedAliases(10);

      expect(aliases.addColumn('User', 'subquery_order_0')).to.equal('subquery_order_0');
      expect(aliases.originalColumnAliases.size).to.equal(0);
    });

    it('finds aliases with or without the path of the association', () => {
      const aliases = new MinifiedAliases(10);
      aliases.addColumn('tasks->tags', 'tasks.tags.label');

      expect(aliases.findColumn('tasks->tags', 'label')).to.equal('_0');
      expect(aliases.findColumn('tasks->tags', 'tasks.tags.label')).to.equal('_0');
      expect(aliases.findColumn('tasks->tags', 'tasks->tags->label')).to.equal('_0');
      expect(aliases.getColumn('tasks->tags', 'label')).to.equal(undefined);
      expect(aliases.findColumn('tasks', 'label')).to.equal(undefined);
      expect(aliases.findColumn('tasks->tags', { label: true })).to.equal(undefined);
    });

    it('does not find the alias of a column of another table', () => {
      const aliases = new MinifiedAliases(10);
      aliases.addColumn('User', 'id');

      expect(aliases.findColumn('User', 'User.id')).to.equal('_0');
      expect(aliases.findColumn('User', 'tasks.id')).to.equal(undefined);
    });
  });

  describe('tables', () => {
    it('only shortens aliases that exceed the limit', () => {
      const aliases = new MinifiedAliases(5);

      expect(aliases.addTable('tasks')).to.equal('tasks');
      expect(aliases.addTable('tasks->tags')).to.equal('%0');
      expect(aliases.addTable('tasks->user')).to.equal('%1');
      expect(aliases.addTable('tasks->tags')).to.equal('%0');
      expect(aliases.getTable('tasks.tags')).to.equal('%0');
      expect(aliases.getTable('unknown')).to.equal('unknown');
    });

    it('measures the length in bytes', () => {
      expect(new MinifiedAliases(6).addTable('ééé')).to.equal('ééé');
      expect(new MinifiedAliases(5).addTable('ééé')).to.equal('%0');
    });

    it('skips reserved aliases', () => {
      const aliases = new MinifiedAliases(5);
      aliases.reserveTable('%0');

      expect(aliases.addTable('tasks->tags')).to.equal('%1');
    });
  });
});
