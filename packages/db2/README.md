<p align="center"><img src="https://raw.githubusercontent.com/sequelize/sequelize/ec80c6252ac500df9342816b7f49957f3974e882/logo.svg" width="100" alt="Sequelize logo" /></p>
<h1 align="center" style="margin-top: 0;"><a href="https://sequelize.org">Sequelize</a></h1>

This library contains the Db2 for Linux, Unix, and Windows dialect of Sequelize. It connects to the database with [`ibm_db`](https://www.npmjs.com/package/ibm_db).

## Installation

Using npm:

```sh
npm install @sequelize/core @sequelize/db2
```

Or using yarn:

```sh
yarn add @sequelize/core @sequelize/db2
```

## Usage

```ts
import { Sequelize } from '@sequelize/core';
import { Db2Dialect } from '@sequelize/db2';

const sequelize = new Sequelize({
  dialect: Db2Dialect,
  database: 'mydb',
  username: 'myuser',
  password: 'mypass',
  hostname: 'localhost',
  port: 50000,
});
```

## Documentation

The documentation of this dialect can be found at <https://sequelize.org/docs/v7/databases/db2/>
