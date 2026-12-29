import { expect } from 'chai';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const LIB_DIR = path.resolve(import.meta.dirname, '..', '..', 'lib');

// Half of the Sequelize class: sequelize.js extends this class, and this class uses Sequelize.
const IGNORED_FILE = 'sequelize-typescript.js';

// ES modules can't be unloaded, so every round loads the package under another URL.
const LOAD_EACH_FILE_FIRST = `
  import fs from 'node:fs';
  import { registerHooks } from 'node:module';
  import { pathToFileURL } from 'node:url';

  const [, libDir, ignoredFile] = process.argv;
  const libUrl = pathToFileURL(libDir).href + '/';
  const failures = [];
  let round = 0;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);

      return result.url.startsWith(libUrl) ? { ...result, url: result.url + '?round=' + round } : result;
    },
  });

  for (const file of fs.readdirSync(libDir, { recursive: true })) {
    if (!file.endsWith('.js') || file === ignoredFile) {
      continue;
    }

    round++;

    try {
      await import(libUrl + file.replaceAll('\\\\', '/'));
    } catch (error) {
      failures.push(file + ': ' + error.message);
    }
  }

  console.log(JSON.stringify({ failures, round }));
`;

function runModule(code: string, ...args: string[]) {
  return JSON.parse(
    execFileSync(process.execPath, ['--input-type=module', '-e', code, ...args], {
      cwd: LIB_DIR,
      encoding: 'utf8',
    }),
  );
}

describe('load order', () => {
  it('can load each file of the package before all others', () => {
    const { failures, round } = runModule(LOAD_EACH_FILE_FIRST, LIB_DIR, IGNORED_FILE);

    expect(failures).to.deep.equal([]);
    expect(round).to.be.greaterThan(100);
  });

  it('can use isModelStatic before the Model class is loaded', () => {
    const result = runModule(`
      import { isModelStatic } from './utils/model-utils.js';

      console.log(JSON.stringify(isModelStatic(class {})));
    `);

    expect(result).to.equal(false);
  });
});
