<p align="center"><img src="https://raw.githubusercontent.com/sequelize/sequelize/ec80c6252ac500df9342816b7f49957f3974e882/logo.svg" width="100" alt="Sequelize logo" /></p>
<h1 align="center" style="margin-top: 0;"><a href="https://sequelize.org">Sequelize</a></h1>

This library contains the SQLite dialect of Sequelize. It connects to the database with the built-in [`node:sqlite`](https://nodejs.org/api/sqlite.html) module of Node.js.

## Installation

Using npm:

```sh
npm install @sequelize/core @sequelize/node-sqlite
```

Or using yarn:

```sh
yarn add @sequelize/core @sequelize/node-sqlite
```

## Usage

```ts
import { Sequelize } from '@sequelize/core';
import { NodeSqliteDialect } from '@sequelize/node-sqlite';

const sequelize = new Sequelize({
  dialect: NodeSqliteDialect,
  storage: 'sequelize.sqlite',
});
```

## Documentation

The documentation of this dialect can be found at <https://sequelize.org/docs/v7/databases/sqlite/>
