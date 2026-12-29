import type { Sequelize } from '@sequelize/core';
import type { PostgresConnection } from '@sequelize/postgres';
import { PostgresQuery } from '@sequelize/postgres';
import { expect } from 'chai';

type QueryCallback = (error: Error | null, result?: unknown) => void;

async function run({ native, error = null }: { native: boolean; error?: Error | null }) {
  const parameters = [
    Buffer.from([0x00, 0xff]),
    new Uint8Array([0x5c]),
    'text',
    null,
    [Buffer.from([0x00])],
  ];

  let sentParameters: unknown;
  const connection = {
    query(_sql: string, values: unknown, callback: QueryCallback) {
      sentParameters = values;
      callback(error, { rows: [], rowCount: 0 });
    },
  } as unknown as PostgresConnection;

  const sequelize = {
    dialect: { options: { native } },
    options: {},
    log() {},
  } as unknown as Sequelize;

  let caughtError: any;
  try {
    await new PostgresQuery(connection, sequelize, { plain: false, raw: false }).run(
      'SELECT 1',
      parameters,
    );
  } catch (error_) {
    caughtError = error_;
  }

  return { parameters, sentParameters, caughtError };
}

describe('PostgresQuery#run', () => {
  it('sends binary parameters to pg-native as hex text', async () => {
    const { sentParameters, caughtError } = await run({ native: true });

    expect(caughtError).to.equal(undefined);
    expect(sentParameters).to.deep.equal([
      String.raw`\x00ff`,
      String.raw`\x5c`,
      'text',
      null,
      [Buffer.from([0x00])],
    ]);
  });

  it('sends binary parameters to pg unchanged', async () => {
    const { parameters, sentParameters, caughtError } = await run({ native: false });

    expect(caughtError).to.equal(undefined);
    expect(sentParameters).to.equal(parameters);
  });

  it('reports the original parameters when a pg-native query fails', async () => {
    const { parameters, caughtError } = await run({ native: true, error: new Error('failure') });

    expect(caughtError.parameters).to.equal(parameters);
  });
});
