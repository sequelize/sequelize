#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getExample } from './get-example.mjs';

/**
 * does not modify the contents of the files but exits with code 1 if outdated, 0 if not
 */
const checkOutdated = process.argv.includes('--check-outdated');

const rootDir = path.dirname(import.meta.dirname);
const examplesDir = 'packages/core/test/types/typescript-docs';

const codeBlock =
  /^(?<prefix>[ \t]*\* )```ts (?<file>[\w./-]*)#(?<name>[\w-]+)(?<imports> \+imports)?(?<eol>\r?\n)(?:[ \t]*\*(?!\/| ```).*\r?\n)*[ \t]*\* ```(?=\r?$)/gm;

const markdownCodeBlock =
  /^(?<prefix>[ \t]*)```ts (?<file>[\w./-]*)#(?<name>[\w-]*)(?<imports> \+imports)?(?<eol>\r?\n)(?:(?![ \t]*```).*\r?\n)*[ \t]*```(?=\r?$)/gm;

const markdownReference = /^[ \t]*(?:`{3,}|~{3,})(?:js|javascript|ts|typescript)[ \t]+[^\s"'=]*#/gm;

const codeBlockStart = /^[ \t]*\*[ \t]+(?:`{3,}|~{3,})(?:js|javascript|ts|typescript)\b/gm;
const anyCodeBlockStart = /^[ \t]*\*[ \t]+(?:```|~~~)/m;
const exampleTag = /^[ \t]*\* @example\b(?:(?!^[ \t]*\* @|\*\/)[^])*/gm;

const errors = [];

const sourceFiles = execFileSync(
  'git',
  [
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    'packages/*/src/*.ts',
    'docs/*.md',
    'docs/*.mdx',
  ],
  { cwd: rootDir, encoding: 'utf8' },
);

await Promise.all(sourceFiles.trim().split(/\r?\n/).map(syncFile));

for (const error of errors) {
  console.error(error);
}

process.exitCode = errors.length > 0 ? 1 : 0;

async function syncFile(sourceFile) {
  const isMarkdown = !sourceFile.endsWith('.ts');
  const syncedBlock = isMarkdown ? markdownCodeBlock : codeBlock;
  const source = await fs.readFile(path.join(rootDir, sourceFile), 'utf8');
  const fileNames = new Set(
    [...source.matchAll(syncedBlock)].map(({ groups }) => getExampleFile(sourceFile, groups.file)),
  );
  const exampleFiles = new Map(
    await Promise.all(
      [...fileNames].map(async file => [
        file,
        await fs.readFile(path.join(rootDir, file), 'utf8').catch(() => null),
      ]),
    ),
  );

  const output = source.replaceAll(syncedBlock, (block, ...args) => {
    const { eol, file, imports = '', name, prefix } = args.at(-1);
    const exampleFile = getExampleFile(sourceFile, file);

    try {
      const example = exampleFiles.get(exampleFile);
      if (example === null) {
        throw new Error('File not found');
      }

      const code = getExample(example, name, { imports: imports !== '' });

      return [
        `\`\`\`ts ${file}#${name}${imports}`,
        ...(isMarkdown ? code : code.replaceAll('*/', '*\\/')).split('\n'),
        '```',
      ]
        .map(line => `${prefix}${line}`.trimEnd())
        .join(eol);
    } catch (error) {
      errors.push(
        `${sourceFile}:${getLine(source, args.at(-3))} ${error.message} (${exampleFile})`,
      );

      return block;
    }
  });

  const contents = checkOutdated ? source : output;
  if (isMarkdown) {
    checkMarkdownReferences(sourceFile, contents);
  } else {
    checkUnsyncedExamples(sourceFile, contents);
  }

  if (output === source) {
    return;
  }

  const examples = [...fileNames].join(', ');
  if (checkOutdated) {
    errors.push(
      `${sourceFile} is outdated. Change the examples in ${examples} and run "yarn format:examples".`,
    );
  } else {
    await fs.writeFile(path.join(rootDir, sourceFile), output);
    console.info(`Updated ${sourceFile} with the examples in ${examples}`);
  }
}

function checkMarkdownReferences(sourceFile, contents) {
  const syncedBlocks = new Set([...contents.matchAll(markdownCodeBlock)].map(match => match.index));
  for (const { index } of contents.matchAll(markdownReference)) {
    if (!syncedBlocks.has(index)) {
      errors.push(
        `${sourceFile}:${getLine(contents, index)} This reference to an example is not valid. See CONTRIBUTING.DOCS.md.`,
      );
    }
  }
}

function checkUnsyncedExamples(sourceFile, contents) {
  const syncedBlocks = new Set([...contents.matchAll(codeBlock)].map(match => match.index));
  const unsyncedExamples = [
    ...[...contents.matchAll(codeBlockStart)].filter(match => !syncedBlocks.has(match.index)),
    ...[...contents.matchAll(exampleTag)].filter(match => !anyCodeBlockStart.test(match[0])),
  ];
  for (const { index } of unsyncedExamples) {
    errors.push(
      `${sourceFile}:${getLine(contents, index)} This example is not copied from a file. See CONTRIBUTING.DOCS.md.`,
    );
  }
}

function getExampleFile(sourceFile, file) {
  if (file) {
    return `${examplesDir}/${file}.ts`;
  }

  if (sourceFile.startsWith('docs/')) {
    return `${examplesDir}/${sourceFile.replace(/\.mdx?$/, '')}.ts`;
  }

  const [, packageName, name] = /^packages\/([^/]+)\/src\/(.+?)(?:\.d)?\.ts$/.exec(sourceFile);

  return `${examplesDir}/${packageName === 'core' ? '' : `${packageName}/`}${name}.ts`;
}

function getLine(source, index) {
  return source.slice(0, index).split('\n').length;
}
