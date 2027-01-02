<p align="center"><img src="https://raw.githubusercontent.com/sequelize/sequelize/ec80c6252ac500df9342816b7f49957f3974e882/logo.svg" width="100" alt="Sequelize logo" /></p>
<h1 align="center" style="margin-top: 0;"><a href="https://sequelize.org">Sequelize</a></h1>

This library contains the MariaDB dialect of Sequelize. It connects to the database with [`mariadb`](https://www.npmjs.com/package/mariadb).

## Installation

Using npm:

```sh
npm install @sequelize/core @sequelize/mariadb
```

Or using yarn:

```sh
yarn add @sequelize/core @sequelize/mariadb
```

## Usage

```ts
import { Sequelize } from '@sequelize/core';
import { MariaDbDialect } from '@sequelize/mariadb';

const sequelize = new Sequelize({
  dialect: MariaDbDialect,
  database: 'mydb',
  user: 'myuser',
  password: 'mypass',
  host: 'localhost',
  port: 3306,
});
```

## Documentation

The documentation of this dialect can be found at <https://sequelize.org/docs/v7/databases/mariadb/>
