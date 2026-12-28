import { isAnyObject, isFunction } from '@sequelize/utils';
import type { PostgresConnectionOptions } from '../connection-manager.js';

const OPTIONS_WITHOUT_EFFECT = [
  'binary',
  'idle_in_transaction_session_timeout',
  'keepAliveInitialDelayMillis',
  'lock_timeout',
  'statement_timeout',
  'stream',
] as const satisfies ReadonlyArray<keyof PostgresConnectionOptions>;

const LIBPQ_SSL_OPTIONS: ReadonlySet<string> = new Set([
  'sslcert',
  'sslkey',
  'sslmode',
  'sslrootcert',
]);

export function assertPgNativeSupportsOptions(options: PostgresConnectionOptions): void {
  const { connectionTimeoutMillis, keepAlive, password, ssl } = options;
  const withoutEffect: string[] = OPTIONS_WITHOUT_EFFECT.filter(name => options[name]);

  if (keepAlive === false) {
    withoutEffect.push('keepAlive: false');
  }

  if (isFunction(password)) {
    withoutEffect.push('password as a function');
  }

  if (connectionTimeoutMillis && connectionTimeoutMillis < 1000) {
    withoutEffect.push('connectionTimeoutMillis below 1000');
  }

  const isSslModeMissing =
    ssl === true || (isAnyObject(ssl) && !ssl.sslmode && !process.env.PGSSLMODE);

  if (isSslModeMissing) {
    withoutEffect.push('ssl without sslmode');
  } else if (isAnyObject(ssl)) {
    for (const [name, value] of Object.entries(ssl)) {
      if (value !== undefined && !LIBPQ_SSL_OPTIONS.has(name)) {
        withoutEffect.push(`ssl.${name}`);
      }
    }
  }

  if (withoutEffect.length === 0) {
    return;
  }

  throw new Error(
    `These options have no effect with pg-native: ${withoutEffect.join(', ')}.${
      isSslModeMissing ? ` To use SSL, set ssl: { sslmode: 'require' }.` : ''
    }`,
  );
}
