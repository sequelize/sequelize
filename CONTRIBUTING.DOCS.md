# Documentation

The sequelize documentation is divided in two parts:

- Tutorials, guides, and example based documentation are written in Markdown
- The API reference is generated automatically from source code comments and types with [TypeDoc](https://typedoc.org/).

The tutorials of Sequelize 7 are in the [`docs`](docs) folder. Those of Sequelize 6 are in the [website repository](https://github.com/sequelize/website/tree/main/versioned_docs/version-6.x.x).

To generate the API reference locally, run `yarn docs` and open the generated `.typedoc-build/index.html` in your favorite browser.

## Code examples in the API reference

The TypeScript examples in our JSDoc are copied from real files, so CI type-checks them.
They live in `packages/core/test/types/typescript-docs`, in a file with the same path as the source file.
For instance, the examples of `packages/core/src/transaction.ts` are in `typescript-docs/transaction.ts`.

To add or change an example:

1. Edit the example file, and mark the part that must be visible:

   ```ts
   export async function lock() {
     await sequelize.transaction(async transaction => {
       // #region lock-update
       await User.findAll({ transaction, lock: Lock.UPDATE });
       // #endregion lock-update
     });
   }
   ```

   For an example of a single line, add `// #line name` at the end of that line instead.
   Models that are used by many examples are in `_setup.ts`.

2. Refer to it with an empty code block in the JSDoc:

   ````ts
   /**
    * ```ts #lock-update
    * ```
    */
   ````

   Use `#lock-update +imports` to also show the `@sequelize/*` imports that the example uses.
   Do this when the import is something the reader has to know about, such as an enum, a decorator or a dialect.
   Use `transaction#lock-update` to show an example of another source file.

3. Run `yarn format:examples` to copy the code. Don't edit the copy in the JSDoc.

The tutorials in the `docs` folder can show examples in the same way, for instance:

````md
```ts transaction#lock-update +imports

```
````

Put new examples of `docs/querying/transactions.md` in `typescript-docs/docs/querying/transactions.ts`, and refer to them with only `#name`.
Use `define#`, without the name of an example, to show the whole file `typescript-docs/define.ts`.

CI fails if an example in the JSDoc of a TypeScript file isn't copied from a file.
Other code blocks, such as SQL, stay in the JSDoc.

## Website

The whole documentation is rendered using [Docusaurus](https://docusaurus.io/) and continuously deployed to https://sequelize.org. See the [website repository](https://github.com/sequelize/website) for more information.

To see your changes to the `docs` folder on the website, clone the website repository and run these commands in it:

```bash
yarn install
git clone <path to your sequelize folder> .sequelize/v7
yarn start
```

The clone only contains what you have committed. Run `git pull` in `.sequelize/v7` to see newer commits.
