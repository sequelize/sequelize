<p align="center"><img src="https://raw.githubusercontent.com/sequelize/sequelize/ec80c6252ac500df9342816b7f49957f3974e882/logo.svg" width="100" alt="Sequelize logo" /></p>
<h1 align="center" style="margin-top: 0;"><a href="https://sequelize.org">Sequelize</a></h1>

This library contains the MySQL dialect of Sequelize. It connects to the database with [`mysql2`](https://www.npmjs.com/package/mysql2).

## Installation

Using npm:

```sh
npm install @sequelize/core @sequelize/mysql
```

Or using yarn:

```sh
yarn add @sequelize/core @sequelize/mysql
```

## Usage

```ts
import { Sequelize } from '@sequelize/core';
import { MySqlDialect } from '@sequelize/mysql';

const sequelize = new Sequelize({
  dialect: MySqlDialect,
  database: 'mydb',
  user: 'myuser',
  password: 'mypass',
  host: 'localhost',
  port: 3306,
});
```

## Documentation

The documentation of this dialect can be found at <https://sequelize.org/docs/v7/databases/mysql/>
