import type { TediousModule } from '../connection-manager.js';
import type { MsSqlDialect } from '../dialect.js';

export async function loadTedious(dialect: MsSqlDialect): Promise<TediousModule> {
  return dialect.options.tediousModule ?? import('tedious');
}
