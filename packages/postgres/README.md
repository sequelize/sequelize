<p align="center"><img src="https://raw.githubusercontent.com/sequelize/sequelize/ec80c6252ac500df9342816b7f49957f3974e882/logo.svg" width="100" alt="Sequelize logo" /></p>
<h1 align="center" style="margin-top: 0;"><a href="https://sequelize.org">Sequelize</a></h1>

This library contains the PostgreSQL dialect of Sequelize. It connects to the database with [`pg`](https://www.npmjs.com/package/pg).

## Installation

Using npm:

```sh
npm install @sequelize/core @sequelize/postgres
```

Or using yarn:

```sh
yarn add @sequelize/core @sequelize/postgres
```

## Usage

```ts
import { Sequelize } from '@sequelize/core';
import { PostgresDialect } from '@sequelize/postgres';

const sequelize = new Sequelize({
  dialect: PostgresDialect,
  database: 'mydb',
  user: 'myuser',
  password: 'mypass',
  host: 'localhost',
  port: 5432,
});
```

## Documentation

The documentation of this dialect can be found at <https://sequelize.org/docs/v7/databases/postgres/>
