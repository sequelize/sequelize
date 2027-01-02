import {
  enqueueOnConnection,
  runInsideQuery,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/connection-queue.js';
import { expect } from 'chai';
import { setImmediate } from 'node:timers/promises';

describe('connection queue', () => {
  function createQuery(log: string[], name: string) {
    return async () => {
      log.push(`start ${name}`);
      await setImmediate();
      log.push(`end ${name}`);

      return name;
    };
  }

  it('runs the queries of one connection one at a time, in order', async () => {
    const connection = {};
    const log: string[] = [];

    const results = await Promise.all([
      enqueueOnConnection(connection, createQuery(log, 'a')),
      enqueueOnConnection(connection, createQuery(log, 'b')),
    ]);

    expect(results).to.deep.equal(['a', 'b']);
    expect(log).to.deep.equal(['start a', 'end a', 'start b', 'end b']);
  });

  it('does not make connections wait for each other', async () => {
    const log: string[] = [];

    await Promise.all([
      enqueueOnConnection({}, createQuery(log, 'a')),
      enqueueOnConnection({}, createQuery(log, 'b')),
    ]);

    expect(log.slice(0, 2)).to.deep.equal(['start a', 'start b']);
  });

  it('continues after a failed query', async () => {
    const connection = {};
    const error = new Error('failed');

    const [failed, next] = await Promise.allSettled([
      enqueueOnConnection(connection, async () => {
        throw error;
      }),
      enqueueOnConnection(connection, async () => 'next'),
    ]);

    expect(failed).to.deep.equal({ status: 'rejected', reason: error });
    expect(next).to.deep.equal({ status: 'fulfilled', value: 'next' });
  });

  it('lets a running query await another query on its connection', async () => {
    const connection = {};
    const log: string[] = [];

    await Promise.all([
      enqueueOnConnection(connection, async () => {
        log.push('start a');
        await runInsideQuery(connection, async () =>
          enqueueOnConnection(connection, createQuery(log, 'inside a')),
        );
        log.push('end a');
      }),
      enqueueOnConnection(connection, createQuery(log, 'b')),
    ]);

    expect(log).to.deep.equal([
      'start a',
      'start inside a',
      'end inside a',
      'end a',
      'start b',
      'end b',
    ]);
  });

  it('queues work that is left behind by runInsideQuery', async () => {
    const connection = {};
    const log: string[] = [];
    let leftBehind: Promise<unknown> | undefined;

    await runInsideQuery(connection, async () => {
      leftBehind = setImmediate().then(async () =>
        enqueueOnConnection(connection, createQuery(log, 'left behind')),
      );
    });
    await Promise.all([enqueueOnConnection(connection, createQuery(log, 'a')), leftBehind]);

    expect(log).to.deep.equal(['start a', 'end a', 'start left behind', 'end left behind']);
  });
});
