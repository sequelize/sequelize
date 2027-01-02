<p align="center"><img src="https://raw.githubusercontent.com/sequelize/sequelize/ec80c6252ac500df9342816b7f49957f3974e882/logo.svg" width="100" alt="Sequelize logo" /></p>
<h1 align="center" style="margin-top: 0;"><a href="https://sequelize.org">Sequelize</a></h1>

This library contains the Microsoft SQL Server dialect of Sequelize. It connects to the database with [`tedious`](https://www.npmjs.com/package/tedious).

## Installation

Using npm:

```sh
npm install @sequelize/core @sequelize/mssql
```

Or using yarn:

```sh
yarn add @sequelize/core @sequelize/mssql
```

## Usage

```ts
import { Sequelize } from '@sequelize/core';
import { MsSqlDialect } from '@sequelize/mssql';

const sequelize = new Sequelize({
  dialect: MsSqlDialect,
  server: 'localhost',
  port: 1433,
  database: 'mydb',
  authentication: {
    type: 'default',
    options: {
      userName: 'myuser',
      password: 'mypass',
    },
  },
});
```

## Documentation

The documentation of this dialect can be found at <https://sequelize.org/docs/v7/databases/mssql/>
