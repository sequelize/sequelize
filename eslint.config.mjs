import { basePreset, nodeAddon } from '@ephys/eslint-config-typescript';
import { fixupPluginRules } from '@eslint/compat';
import chaiExpect from 'eslint-plugin-chai-expect';
import chaiFriendly from 'eslint-plugin-chai-friendly';
import jsdoc from 'eslint-plugin-jsdoc';
import mocha from 'eslint-plugin-mocha';
import globals from 'globals';
import fs from 'node:fs';
import path from 'node:path';

// These plugins (pulled in by @ephys/eslint-config) still use rule context APIs
// that were removed in ESLint 10, so their rules are wrapped with @eslint/compat.
const legacyPlugins = new Set(['import', 'json', 'lodash', 'sort-destructure-keys']);

const ephysPreset = basePreset(import.meta.dirname).map(config => {
  let result = config;

  if (config.plugins) {
    result = {
      ...result,
      plugins: Object.fromEntries(
        Object.entries(config.plugins).map(([name, plugin]) => [
          name,
          legacyPlugins.has(name) ? fixupPluginRules(plugin) : plugin,
        ]),
      ),
    };
  }

  // The preset tells eslint-plugin-import to parse .js files with @babel/eslint-parser,
  // which it no longer depends on. typescript-eslint's parser handles plain JavaScript as well.
  const importParsers = config.settings?.['import/parsers'];
  if (importParsers) {
    const { '@babel/eslint-parser': babelExtensions = [], ...parsers } = importParsers;

    result = {
      ...result,
      settings: {
        ...config.settings,
        'import/parsers': {
          ...parsers,
          '@typescript-eslint/parser': [
            ...(parsers['@typescript-eslint/parser'] ?? []),
            ...babelExtensions,
            '.cjs',
          ],
        },
      },
    };
  }

  return result;
});

const legacyThisTestsFile = 'packages/core/test/legacy-this-tests.json';
const legacyThisTests = readTestFileList(legacyThisTestsFile);

function readTestFileList(listFile) {
  const files = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, listFile)));
  const removedFiles = files.filter(file => !fs.existsSync(path.join(import.meta.dirname, file)));

  if (removedFiles.length > 0) {
    const message = `These files no longer exist. Remove them from ${listFile}:\n${removedFiles.join('\n')}`;

    // Not an error outside CI: it would stop linting in editors and pre-commit hooks while a file is being converted.
    if (process.env.CI) {
      throw new Error(message);
    }

    console.warn(message);
  }

  return files;
}

export default [
  {
    ignores: [
      'packages/*/lib/**/*',
      'packages/*/types/**/*',
      'packages/**/skeletons/**/*',
      '.typedoc-build/**/*',
      '.nx/**/*',
      'packages/cli/migrations/**/*',
      'packages/cli/seeds/**/*',
    ],
  },
  ...ephysPreset,
  ...nodeAddon,
  {
    plugins: {
      mocha,
      jsdoc,
    },
    languageOptions: {
      // @ephys/eslint-config defaults to 2021, which cannot parse top-level await or private class fields
      ecmaVersion: 'latest',
      globals: {
        ...globals.mocha,
      },
    },
    rules: {
      'jsdoc/check-param-names': 'error',
      'jsdoc/check-tag-names': 'error',
      'jsdoc/check-types': 'off',
      'jsdoc/tag-lines': ['error', 'any', { startLines: 1 }],
      'jsdoc/no-undefined-types': 'off',
      'jsdoc/require-description-complete-sentence': 'off',
      'jsdoc/require-example': 'off',
      'jsdoc/require-hyphen-before-param-description': 'off',
      'jsdoc/require-param': 'error',
      'jsdoc/require-param-description': 'off',
      'jsdoc/require-param-name': 'error',
      'jsdoc/require-param-type': 'off',
      'jsdoc/require-returns-description': 'off',
      'jsdoc/require-returns-type': 'off',
      'jsdoc/valid-types': 'error',
      'jsdoc/no-types': 'error',

      'no-restricted-globals': [
        'error',
        {
          name: 'AggregateError',
          message:
            'Import AggregateError from @sequelize/core. The global AggregateError is a different class.',
        },
      ],

      // TODO: enable in follow-up PR. Requires the utils package.
      'no-restricted-syntax': 'off',
      'no-restricted-imports': 'off',
      '@typescript-eslint/no-restricted-types': 'off',
      // TODO: enable in follow-up PR. Requires enabling TSC's noUncheckedIndexedAccess
      '@typescript-eslint/no-unnecessary-condition': 'off',
      // TODO: enable in follow-up PR. Requires manual code changes.
      '@typescript-eslint/naming-convention': 'off',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/member-ordering': 'off',
      'unicorn/no-object-as-default-parameter': 'off',
      '@typescript-eslint/prefer-optional-chain': 'off',
      'logical-assignment-operators': 'off',
      // TODO: enable in a follow-up PR (4 findings in model-definition.ts).
      // ESLint 10 fixed a bug that made max-depth undercount blocks nested inside else-if chains.
      'max-depth': 'off',
    },
    settings: {
      jsdoc: {
        tagNamePreference: {
          augments: 'extends',
        },
        structuredTags: {
          typeParam: {
            type: false,
            required: ['name'],
          },
          category: {
            type: false,
            required: ['name'],
          },
          internal: {
            type: false,
          },
          hidden: {
            type: false,
          },
        },
      },
    },
  },
  {
    files: ['**/*.js', '**/*.ts'],
    rules: {
      // Top-level await in our packages would break the applications that load them with require().
      'unicorn/prefer-top-level-await': 'off',
    },
  },
  {
    files: ['**/*.cjs', 'dev/update-authors.js', 'typedoc.js'],
    rules: {
      'unicorn/prefer-module': 'off',
      'import/no-commonjs': 'off',
    },
  },
  {
    files: ['**/*.ts'],
    rules: {
      // typescript-eslint v8 stopped treating a `default` clause as exhaustive for union types.
      // Keep the previous behavior, which is what the codebase was written against.
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    rules: {
      'jsdoc/no-types': 'off',
      'jsdoc/require-param-type': 'error',
      'jsdoc/check-types': 'error',
      'jsdoc/require-returns-type': 'error',
    },
  },
  {
    files: ['**/*.js'],
    rules: {
      // These rules have been disabled in .js files to ease adoption.
      // They'll be fixed during the TS migration.
      // Remove these once most files have been migrated to TS.

      // This will catch a lot of bugs with early-returns
      'consistent-return': 'off',

      // code smells that should be resolved
      'no-restricted-syntax': 'off',
      'no-await-in-loop': 'off',
      'default-case': 'off',
      'no-loop-func': 'off',
      'no-shadow': 'off',
      'default-param-last': 'off',
      'no-fallthrough': 'off',
      'prefer-rest-params': 'off',
      'no-loss-of-precision': 'off',

      // optimisation
      'unicorn/consistent-function-scoping': 'off',

      // array.reduce is difficult to reason about and can almost always
      // be replaced by a more explicit method
      'unicorn/no-array-reduce': 'off',
      'unicorn/no-array-for-each': 'off',
      'unicorn/prefer-spread': 'off',

      // makes code clearer
      'unicorn/prefer-default-parameters': 'off',
      'max-statements-per-line': 'off',

      // makes debug easier
      'func-names': 'off',

      // multi-assigns can be difficult to understand
      // https://eslint.org/docs/rules/no-multi-assign
      'no-multi-assign': 'off',

      // GitHub's display length is 125 chars.
      // This enforces that length.
      'max-len': 'off',
      'max-depth': 'off',

      // Reduce diff noise.
      'import/order': 'off',

      // consistency
      'unicorn/filename-case': 'off',

      // Passing a function reference to an array callback can accidentally introduce bug
      // due to array methods passing more than one parameter.
      'unicorn/no-array-callback-reference': 'off',
    },
  },
  {
    // most tests are written in old JS style
    // let's disable the most problematic rules for now.
    // they're only disabled for .js files.
    // .ts files will need to migrate.
    files: ['packages/*/test/**/*.js'],
    rules: {
      'func-names': 'off',
      'import/order': 'off',

      'consistent-this': 'off',
      'no-invalid-this': 'off',
      'unicorn/no-this-assignment': 'off',
      'no-unused-expressions': 'off',
      camelcase: 'off',
      'no-console': 'off',
      'no-prototype-builtins': 'off',
      'no-multi-spaces': 'off',
      'unicorn/error-message': 'off',
    },
  },
  {
    // Disable slow rules that are not important in tests (perf)
    files: ['packages/*/test/**/*', '**/*.test.{ts,js}'],
    plugins: {
      'chai-expect': chaiExpect,
      'chai-friendly': chaiFriendly,
    },
    languageOptions: {
      globals: {
        ...globals.mocha,
      },
    },
    rules: {
      'import/no-extraneous-dependencies': 'off',
      // no need to check jsdoc in tests & docs
      'jsdoc/check-types': 'off',
      'jsdoc/valid-types': 'off',
      'jsdoc/tag-lines': 'off',
      'jsdoc/check-tag-names': 'off',

      // Enable test-specific rules (perf)
      'mocha/no-exclusive-tests': 'error',
      'mocha/no-pending-tests': 'warn',

      // it's fine if we're not very efficient in tests.
      'no-inner-declarations': 'off',

      // Chai assertions such as `expect(x).to.be.true` are expressions, which chai-friendly allows.
      // chai-expect reports assertions that check nothing, such as an `expect(x)` that never reaches a matcher.
      'no-unused-expressions': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
      'chai-friendly/no-unused-expressions': [
        'error',
        { allowShortCircuit: true, allowTernary: true },
      ],
      'chai-expect/missing-assertion': 'error',
      'chai-expect/no-inner-compare': 'error',
      'chai-expect/no-inner-literal': 'error',
      'chai-expect/no-uncalled-method': 'error',
      'chai-expect/terminating-properties': 'error',

      // Allow regular functions (needed for this.timeout() in Mocha describe blocks)
      'func-names': 'off',
      '@typescript-eslint/no-invalid-this': 'off',
    },
  },
  {
    files: ['packages/*/test/**/*.ts', '**/*.test.ts'],
    rules: {
      // chai-as-promised assertions are thenables, and must be awaited to be able to fail
      '@typescript-eslint/no-floating-promises': [
        'error',
        {
          ignoreIIFE: true,
          allowForKnownSafeCalls: [
            { from: 'package', name: ['describe', 'it', 'test'], package: 'node:test' },
          ],
          checkThenables: true,
        },
      ],
    },
  },
  {
    files: ['packages/*/test/types/**/*'],
    rules: {
      // This code is never executed, it's typing only, so these rules make no sense:
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-shadow': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      'chai-friendly/no-unused-expressions': 'off',
      'no-console': 'off',
    },
  },
  {
    files: ['**/tsconfig.json'],
    rules: {
      'json/*': ['error', { allowComments: true }],
    },
  },
  {
    files: ['docs/**/_category_.json'],
    rules: {
      // Docusaurus requires this file name
      'unicorn/filename-case': 'off',
    },
  },
  {
    files: ['packages/**/*.test.js'],
    // prevents disabling the rule below with an eslint-disable comment
    linterOptions: {
      noInlineConfig: true,
    },
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Program',
          message: 'Write tests in TypeScript.',
        },
      ],
    },
  },
  {
    files: ['packages/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '/support\\.js$',
              importNamePattern: '^\\*$',
              message: 'Import what you need by name.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/**/*.test.ts'],
    ignores: legacyThisTests,
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.name=/^(it|before|beforeEach|after|afterEach)$/] > FunctionExpression MemberExpression[object.type="ThisExpression"]:not([computed=false][property.name=/^(currentTest|retries|skip|slow|test|timeout)$/]):not(CallExpression[callee.name=/^(it|before|beforeEach|after|afterEach)$/] > FunctionExpression :matches(FunctionExpression, FunctionDeclaration) MemberExpression)',
          message: `Properties of the Mocha context have no types. Use variables or \`beforeEach2\` instead. Only the legacy files listed in ${legacyThisTestsFile} may still use them.`,
        },
      ],
    },
  },
  {
    files: ['sscce.ts'],
    rules: {
      'no-console': 'off',
      // sscce.ts imports workspace packages that are not listed in the root package.json
      'import/no-extraneous-dependencies': 'off',
    },
  },
  {
    files: ['eslint.config.mjs'],
    rules: {
      'import/no-default-export': 'off',
    },
  },
];
