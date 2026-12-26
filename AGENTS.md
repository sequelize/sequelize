# AGENTS.md

Guidance for AI coding agents working in this repository. This is the only agent instruction file here; keep agent guidance in it rather than adding tool-specific copies. `CLAUDE.md` imports this file. Human contributor documentation lives in [CONTRIBUTING.md](CONTRIBUTING.md).

## Setup and build

```bash
node --version          # must be 22, 24, or 26; prefer 26, which CI uses for lint and typings
yarn install --immutable
yarn build              # Nx-cached; cheap when nothing changed
node build-packages.mjs core   # build a single package
yarn nx reset           # only if Nx caching misbehaves
```

- Tests import packages through their built `lib/` output. **Rebuild after every source change or branch switch before running tests**, or the tests exercise stale code.
- Install downloads or builds native drivers (`sqlite3`, `ibm_db`, `odbc`). If a package fails to load, check its driver first. On macOS, importing `@sequelize/db2-ibmi` also needs a system `unixODBC` providing `libodbc.2.dylib`.
- Node.js 26 has no Corepack. If `yarn` is missing, run `node .yarn/releases/yarn-*.cjs` instead. Install and test with the same Node.js major, because native drivers are built for one version.
- Yarn only runs install scripts of packages listed under `dependenciesMeta` in the root `package.json`. Add a new dependency that needs one there: the install succeeds without it, and the package fails later with a missing binding.
- `src/index.ts` in the dialect, utils and cli packages is generated from the files in `src`: run `yarn sync-exports` in the package after adding, removing or renaming a file. The `index.mjs` files are hand-written: add every new runtime export there. CI checks both (`yarn test-exports`, `yarn test-unit-esm`).

## Test

```bash
yarn test:format                                              # eslint + prettier (check); `yarn format` autofixes
yarn test-typings
yarn lerna run test-sqlite3                                   # documented baseline
yarn lerna run test-integration-sqlite3 --scope=@sequelize/core   # lightest DB-backed path
yarn lerna run test-unit-postgres --scope=@sequelize/core      # one dialect
yarn lerna run test-unit --scope=@sequelize/postgres           # dialect package's own tests

cd packages/core && DIALECT=sqlite3 yarn mocha test/integration/utils.test.ts   # single file
```

- Non-SQLite integration tests need the matching database. Start one with `yarn start-<dialect>-oldest` or `yarn start-<dialect>-latest` (Docker; definitions in `dev/<dialect>/{oldest,latest}`), stop with `yarn stop-<dialect>`, and wipe containers and volumes with `yarn reset-<dialect>`. Only mariadb, mysql, postgres, mssql, db2 and oracle have these scripts; snowflake and ibmi need an external server.
- **Integration tests drop every table and schema on the server, and on Postgres, SQL Server and Snowflake every other database too.** Never point them at a server with data to keep, and never run two suites at once against one server or in one checkout.
- Pull requests run a reduced CI matrix; the merge queue runs the full one, with the oldest and latest version of each database. The oldest SQL Server is not tested, and snowflake and ibmi only have unit tests, so CI does not catch a regression there.
- `yarn test-unit` starts with `test/esm-named-exports.test.js`, which imports every published package except the CLI. `packages/core/test/config/config.ts` also imports every dialect package, so even SQLite-scoped core tests need every connector installed. A failure here is usually a missing local prerequisite, not a code defect. On Ubuntu 26.04, run `dev/db2/provide-libxml2.sh` (uses sudo) for `ibm_db`.
- `yarn sscce-sqlite3` (or `yarn sscce-<dialect>`) is the quickest end-to-end smoke check after a build.

## Project map

- Yarn 4 + Lerna monorepo. Use Yarn for all dependency and workspace tasks; the repo relies on Yarn workspaces and patches.
- Edit `packages/*/src`. `packages/*/lib` is build output; never hand-edit it.

## Architecture

- Dialect packages extend the abstract classes in `packages/core/src/abstract-dialect`: `dialect.ts`, `query-generator.js` (with `query-generator-typescript.ts`), `query-interface.js` (with `query-interface-typescript.ts`), `query.ts`, and `connection-manager.ts`.
- Each dialect mirrors that layout in `packages/<dialect>/src`: `dialect.ts` declares support flags, `query-generator.js` builds SQL, `query-interface.js` implements schema operations, `query.js` executes and maps results, and `connection-manager.ts` wraps the driver. The TypeScript migration is uneven — `sqlite3`, `ibmi` and `snowflake` already have a `query-interface.ts`, and dialect-side TypeScript halves are named `*.internal.ts`. Check the files before assuming.
- The codebase is migrating from JavaScript to TypeScript. Legacy `.js` classes extend a TypeScript counterpart (`Model extends ModelTypeScript`, `AbstractQueryGenerator extends AbstractQueryGeneratorTypeScript`) with a co-located `.d.ts`. Add new methods to the TypeScript class (`*-typescript.ts` or `*.internal.ts`) and write every new file in TypeScript, rather than extending the legacy `.js` file.
- Legacy `.js` sources have hand-written `.d.ts` files beside them. The build copies these verbatim rather than generating them, so nothing catches a `.d.ts` that has drifted from its implementation — update both together.
- Files to know: `packages/core/src/model.js`, `sequelize.js`, `associations/`, `data-types.ts`, `abstract-dialect/`. `@sequelize/utils` holds shared helpers.
- Check `dialect.supports` flags instead of comparing dialect names. If no flag fits, consider adding one.
- In `@sequelize/db2`, call `ibm_db` through `callIbmDb`. Awaiting its own promises hangs on Node.js 26.
- When changing query generation, update the abstract implementation in core and check every dialect override — do not generalise from one dialect.
- Packages publish dual CommonJS/ESM builds through `exports`: `lib/` carries `.js`/`.d.ts` and `.mjs`/`.d.mts`. `@sequelize/core/decorators-legacy` is a separate subpath export.

## Code comments

Do not add comments that explain what the code does or why it changed. Pin the behaviour with a test and put the reasoning in the pull request description. JSDoc on public types and a `TODO` with an issue link are fine.

## Testing conventions

Read [TESTING.md](TESTING.md) before writing or changing a test. Many legacy `.js` tests do not follow it; do not copy their style.

**The default integration reset mode, `drop`, unregisters every model after each test**, so a suite that defines its models once in `beforeAll2` must call `setResetMode('destroy')`, or every test after the first fails.

## Branching and PRs

- Target `main`. `v6` is an exceptional target, only when agreed with maintainers.
- PR titles follow the repository's conventional commit scheme — `docs`, `feat`, `fix`, or `meta`, optionally scoped: `fix(postgres): ...`.
- Update documentation when a public API or user-visible behaviour changes.
- `main` has a merge queue, so a branch does not have to be up to date. Do not merge `main` into a pull request without a reason, such as a conflict: it restarts CI.

## Security

- Read [SECURITY.md](SECURITY.md) before reporting a suspected vulnerability.
- **If a finding may be a Sequelize vulnerability, it and every PoC, regression test, and technical detail must stay private.** Never open a public issue or pull request containing them.
- A finding needs an input the attacker controls, a public API that input reaches, and a concrete impact. If one is missing, say so and drop the finding.
- Prove it with a short regression test that starts from a public API, in a realistic application, and asserts the secure behaviour: it must fail now and pass unchanged after the fix. Report the command that runs it and its real output.
- Do not assign a severity: maintainers decide that.
