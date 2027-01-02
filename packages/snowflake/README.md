<p align="center"><img src="https://raw.githubusercontent.com/sequelize/sequelize/ec80c6252ac500df9342816b7f49957f3974e882/logo.svg" width="100" alt="Sequelize logo" /></p>
<h1 align="center" style="margin-top: 0;"><a href="https://sequelize.org">Sequelize</a></h1>

This library contains the Snowflake dialect of Sequelize. It connects to the database with [`snowflake-sdk`](https://www.npmjs.com/package/snowflake-sdk).

> [!WARNING]
> This dialect is not integration tested against an actual Snowflake database, so we cannot guarantee that it works as expected.
> Contributions that help us improve it are welcome.

## Installation

Using npm:

```sh
npm install @sequelize/core @sequelize/snowflake
```

Or using yarn:

```sh
yarn add @sequelize/core @sequelize/snowflake
```

## Usage

```ts
import { Sequelize } from '@sequelize/core';
import { SnowflakeDialect } from '@sequelize/snowflake';

const sequelize = new Sequelize({
  dialect: SnowflakeDialect,
  accessUrl: 'https://myaccount.us-east-1.snowflakecomputing.com',
  role: 'myrole',
  warehouse: 'mywarehouse',
  username: 'myuser',
  password: 'mypass',
  database: 'mydb',
});
```

## Documentation

The documentation of this dialect can be found at <https://sequelize.org/docs/v7/databases/snowflake/>
