#!/usr/bin/env node

import glob from 'fast-glob';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

// if this script is moved, this will need to be adjusted
const packagesDir = path.join(import.meta.dirname, 'packages');
const packages = await fs.readdir(packagesDir);

const packageName = process.argv[2];
if (!packageName || !packages.includes(packageName)) {
  console.error(
    `Please specify the name of the package to build: node build-packages.mjs <package-name> (one of ${packages.join(', ')})`,
  );
  process.exit(1);
}

console.info(`Compiling package ${packageName}`);

const packageDir = path.join(packagesDir, packageName);
const sourceDir = path.join(packageDir, 'src');
const libDir = path.join(packageDir, 'lib');

await fs.rm(libDir, { recursive: true, force: true });

// TypeScript does not emit .js files that have a .d.ts file next to them, so both are copied as they are.
const filesToCopy = await glob('**/*.{js,d.ts}', { cwd: sourceDir });

await Promise.all([
  ...filesToCopy.map(async file => {
    const to = path.join(libDir, file);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(path.join(sourceDir, file), to);
  }),
  promisify(execFile)(
    process.execPath,
    [path.join(import.meta.dirname, 'node_modules/typescript/bin/tsc')],
    { cwd: packageDir },
  ).catch(error => {
    console.error(error.stdout);
    process.exitCode = 1;
  }),
]);
