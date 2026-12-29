import { expect } from 'chai';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const LIB_DIR = path.resolve(__dirname, '..', '..', 'lib');

// Half of the Sequelize class: sequelize.js extends this class, and this class uses Sequelize.
const IGNORED_FILE = 'sequelize-typescript.js';

const LOAD_EACH_FILE_FIRST = `
  const fs = require('node:fs');
  const path = require('node:path');
  const [, libDir, ignoredFile] = process.argv;
  const failures = [];

  for (const file of fs.readdirSync(libDir, { recursive: true })) {
    if (!file.endsWith('.js') || file === ignoredFile) {
      continue;
    }

    for (const loadedFile of Object.keys(require.cache)) {
      if (loadedFile.startsWith(libDir)) {
        delete require.cache[loadedFile];
      }
    }

    try {
      require(path.join(libDir, file));
    } catch (error) {
      failures.push(file + ': ' + error.message);
    }
  }

  console.log(JSON.stringify(failures));
`;

describe('load order', () => {
  it('can load each file of the package before all others', () => {
    const output = execFileSync(
      process.execPath,
      ['-e', LOAD_EACH_FILE_FIRST, LIB_DIR, IGNORED_FILE],
      { encoding: 'utf8' },
    );

    expect(JSON.parse(output)).to.deep.equal([]);
  });

  it('can use isModelStatic before the Model class is loaded', () => {
    const output = execFileSync(
      process.execPath,
      [
        '-e',
        `console.log(JSON.stringify(require('./utils/model-utils.js').isModelStatic(class {})))`,
      ],
      { cwd: LIB_DIR, encoding: 'utf8' },
    );

    expect(JSON.parse(output)).to.equal(false);
  });
});
