import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sequelize } from '../../support.js';
import { arrays, json, ranges, strings, values } from '../../types/typescript-docs/model.js';

const exampleFile = path.join(import.meta.dirname, '../../types/typescript-docs/model.ts');

describe('documented SQL of the WhereOperators examples', () => {
  if (sequelize.dialect.name !== 'postgres') {
    return;
  }

  it('matches the generated SQL', async () => {
    const source = await fs.readFile(exampleFile, 'utf8');
    const documentedSql = [
      ...source.matchAll(/^ {2}\{ .+ \}, \/\/ (?<sql>.+?)(?: #line \S+)?\r?$/gm),
    ].map(match => match.groups!.sql);

    const rangeModel = sequelize.define('RangeExample', { a: DataTypes.RANGE(DataTypes.INTEGER) });
    const generatedSql = [
      ...[...values, ...strings, ...arrays].map(a =>
        sequelize.queryGenerator.whereItemsQuery({ a }),
      ),
      ...ranges.map(a => sequelize.queryGenerator.whereItemsQuery({ a }, { model: rangeModel })),
      ...json.map(a => sequelize.queryGenerator.whereItemsQuery({ a })),
    ];

    expect(generatedSql.map(normalize)).to.deep.equal(
      documentedSql.map(documented => normalize(`"a" ${documented}`)),
    );
  });
});

function normalize(query: string): string {
  return query.replaceAll(', ', ',');
}
