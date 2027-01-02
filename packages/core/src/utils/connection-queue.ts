import { AsyncLocalStorage } from 'node:async_hooks';

interface RunningQuery {
  connection: object;
  running: boolean;
}

/**
 * The last query queued on each connection. These promises only ever resolve,
 * so a failed query does not block the ones behind it.
 */
const queues = new WeakMap<object, Promise<void>>();

const runningQueryStorage = new AsyncLocalStorage<RunningQuery>();

/**
 * Runs a query after the queries that were queued on the same connection before it,
 * for dialects that cannot run several queries on one connection at once.
 *
 * @param connection The connection the query uses
 * @param run Sends the query
 */
export async function enqueueOnConnection<T>(
  connection: object,
  run: () => Promise<T>,
): Promise<T> {
  const runningQuery = runningQueryStorage.getStore();
  if (runningQuery?.running && runningQuery.connection === connection) {
    return run();
  }

  const previous = queues.get(connection);
  let done!: () => void;
  queues.set(
    connection,
    new Promise(resolve => {
      done = resolve;
    }),
  );

  // Errors only keep the caller's async stack trace with await, not with .then().
  try {
    await previous;

    return await run();
  } finally {
    done();
  }
}

/**
 * Lets the queries sent by `callback` skip the queue of `connection`.
 * `Query#run` must use this to await another query on its own connection: that query would otherwise wait for it.
 *
 * @param connection The connection of the running query
 * @param callback Sends the other queries
 */
export async function runInsideQuery<T>(
  connection: object,
  callback: () => Promise<T>,
): Promise<T> {
  const runningQuery = { connection, running: true };
  try {
    return await runningQueryStorage.run(runningQuery, callback);
  } finally {
    runningQuery.running = false;
  }
}
