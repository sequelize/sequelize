const { expect } = require('chai');
const { existsSync, readdirSync, readFileSync } = require('node:fs');
const path = require('node:path');

/**
 * CommonJS projects can load our ES modules with require(), as long as no module that we load uses top-level await.
 */
describe('require()', () => {
  const packagesDir = path.join(__dirname, '../packages');

  for (const folder of readdirSync(packagesDir)) {
    const file = path.join(packagesDir, folder, 'package.json');
    // the CLI is not meant to be imported by CommonJS files, its configuration loader uses top-level await
    if (folder === 'cli' || !existsSync(file)) {
      continue;
    }

    const { exports, name } = JSON.parse(readFileSync(file, 'utf-8'));
    for (const subPath of Object.keys(exports)) {
      if (subPath.includes('*') || subPath.endsWith('.json')) {
        continue;
      }

      const specifier = path.posix.join(name, subPath);
      it(`can load ${specifier}`, () => {
        expect(Object.keys(require(specifier)).length).to.be.greaterThan(0);
      });
    }
  }
});
