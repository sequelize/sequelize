<p align="center"><img src="https://raw.githubusercontent.com/sequelize/sequelize/ec80c6252ac500df9342816b7f49957f3974e882/logo.svg" width="100" alt="Sequelize logo" /></p>
<h1 align="center" style="margin-top: 0;"><a href="https://sequelize.org">Sequelize</a></h1>

This library contains the Db2 for IBM i dialect of Sequelize. It connects to the database with [`odbc`](https://www.npmjs.com/package/odbc).

> [!WARNING]
> This dialect is not integration tested against an actual Db2 for IBM i database, so we cannot guarantee that it works as expected.
> Contributions that help us improve it are welcome.

## Installation

Using npm:

```sh
npm install @sequelize/core @sequelize/db2-ibmi
```

Or using yarn:

```sh
yarn add @sequelize/core @sequelize/db2-ibmi
```

## Usage

```ts
import { Sequelize } from '@sequelize/core';
import { IBMiDialect } from '@sequelize/db2-ibmi';

const sequelize = new Sequelize({
  dialect: IBMiDialect,
  odbcConnectionString: 'DSN=MYDSN;UID=myuser;PWD=mypass',
});
```

## Documentation

The documentation of this dialect can be found at <https://sequelize.org/docs/v7/databases/ibmi/>
