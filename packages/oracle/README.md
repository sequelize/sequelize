<p align="center"><img src="https://raw.githubusercontent.com/sequelize/sequelize/ec80c6252ac500df9342816b7f49957f3974e882/logo.svg" width="100" alt="Sequelize logo" /></p>
<h1 align="center" style="margin-top: 0;"><a href="https://sequelize.org">Sequelize</a></h1>

This library contains the Oracle Database dialect of Sequelize. It connects to the database with [`oracledb`](https://www.npmjs.com/package/oracledb).

## Installation

Using npm:

```sh
npm install @sequelize/core @sequelize/oracle
```

Or using yarn:

```sh
yarn add @sequelize/core @sequelize/oracle
```

## Usage

```ts
import { Sequelize } from '@sequelize/core';
import { OracleDialect } from '@sequelize/oracle';

const sequelize = new Sequelize({
  dialect: OracleDialect,
  database: 'mydb',
  username: 'myuser',
  password: 'mypass',
  host: 'localhost',
  port: 1521,
});
```

## Documentation

The documentation of this dialect can be found at <https://sequelize.org/docs/v7/databases/oracle/>
