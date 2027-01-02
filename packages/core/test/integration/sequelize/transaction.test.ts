import type { InferAttributes, InferCreationAttributes } from '@sequelize/core';
import {
  ConstraintChecking,
  DataTypes,
  IsolationLevel,
  Model,
  Transaction,
  TransactionNestMode,
  TransactionType,
  UniqueConstraintError,
} from '@sequelize/core';
import { runInsideQuery } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/connection-queue.js';
import { Attribute, NotNull } from '@sequelize/core/decorators-legacy';
import type { MsSqlConnection } from '@sequelize/mssql';
import { assert, expect } from 'chai';
import delay from 'delay';
import type { SinonStub } from 'sinon';
import sinon from 'sinon';
import {
  beforeAll2,
  createMultiTransactionalTestSequelizeInstance,
  createSingleTransactionalTestSequelizeInstance,
  getTestDialect,
  getTestDialectTeaser,
  sequelize,
  setResetMode,
} from '../support.js';

const dialectName = getTestDialect();

describe(getTestDialectTeaser('Sequelize#transaction'), () => {
  if (!sequelize.dialect.supports.transactions) {
    return;
  }

  let stubs: SinonStub[] = [];

  afterEach(() => {
    for (const stub of stubs) {
      stub.restore();
    }

    stubs = [];
  });

  describe('nested managed transactions', () => {
    it('reuses the parent transaction by default', async () => {
      await sequelize.transaction(async transaction1 => {
        await sequelize.transaction({ transaction: transaction1 }, async transaction2 => {
          expect(transaction2).to.equal(
            transaction1,
            'transaction1 and transaction2 should be the same',
          );
        });
      });
    });

    it('requires compatible options if nestMode is set to "reuse"', async () => {
      await sequelize.transaction(async transaction1 => {
        if (sequelize.dialect.supports.startTransaction.transactionType) {
          await expect(
            sequelize.transaction(
              { transaction: transaction1, type: TransactionType.EXCLUSIVE },
              async () => {
                /* noop */
              },
            ),
          ).to.be.rejectedWith(
            'Requested transaction type (EXCLUSIVE) is not compatible with the one of the existing transaction (DEFERRED)',
          );
        } else {
          await expect(
            sequelize.transaction(
              { transaction: transaction1, type: TransactionType.EXCLUSIVE },
              async () => {
                /* noop */
              },
            ),
          ).to.be.rejectedWith(
            `The ${sequelize.dialect.name} dialect does not support transaction types.`,
          );
        }

        await expect(
          sequelize.transaction(
            { transaction: transaction1, isolationLevel: IsolationLevel.READ_UNCOMMITTED },
            async () => {
              /* noop */
            },
          ),
        ).to.be.rejectedWith(
          'Requested isolation level (READ UNCOMMITTED) is not compatible with the one of the existing transaction (unspecified)',
        );

        await expect(
          sequelize.transaction(
            { transaction: transaction1, constraintChecking: ConstraintChecking.IMMEDIATE },
            async () => {
              /* noop */
            },
          ),
        ).to.be.rejectedWith(
          'Requested transaction constraintChecking (IMMEDIATE) is not compatible with the one of the existing transaction (none)',
        );

        await expect(
          sequelize.transaction({ transaction: transaction1, readOnly: true }, async () => {
            /* noop */
          }),
        ).to.be.rejectedWith(
          'Requested a transaction in read-only mode, which is not compatible with the existing read/write transaction',
        );
      });
    });

    it('creates a savepoint if nestMode is set to "savepoint"', async () => {
      await sequelize.transaction(async transaction1 => {
        await sequelize.transaction(
          { transaction: transaction1, nestMode: TransactionNestMode.savepoint },
          async transaction2 => {
            expect(transaction2).to.not.equal(
              transaction1,
              'transaction1 and transaction2 should not be the same',
            );
            expect(transaction2.parent).to.equal(
              transaction1,
              'transaction2.parent should be transaction1',
            );
          },
        );
      });
    });

    it('requires compatible options if nestMode is set to "savepoint"', async () => {
      await sequelize.transaction(async transaction1 => {
        const commonOptions = {
          transaction: transaction1,
          nestMode: TransactionNestMode.savepoint,
        };

        if (sequelize.dialect.supports.startTransaction.transactionType) {
          await expect(
            sequelize.transaction(
              { ...commonOptions, type: TransactionType.EXCLUSIVE },
              async () => {
                /* noop */
              },
            ),
          ).to.be.rejectedWith(
            'Requested transaction type (EXCLUSIVE) is not compatible with the one of the existing transaction (DEFERRED)',
          );
        } else {
          await expect(
            sequelize.transaction(
              { ...commonOptions, type: TransactionType.EXCLUSIVE },
              async () => {
                /* noop */
              },
            ),
          ).to.be.rejectedWith(
            `The ${sequelize.dialect.name} dialect does not support transaction types.`,
          );
        }

        await expect(
          sequelize.transaction(
            { ...commonOptions, isolationLevel: IsolationLevel.READ_UNCOMMITTED },
            async () => {
              /* noop */
            },
          ),
        ).to.be.rejectedWith(
          'Requested isolation level (READ UNCOMMITTED) is not compatible with the one of the existing transaction (unspecified)',
        );

        await expect(
          sequelize.transaction(
            { ...commonOptions, constraintChecking: ConstraintChecking.IMMEDIATE },
            async () => {
              /* noop */
            },
          ),
        ).to.be.rejectedWith(
          'Requested transaction constraintChecking (IMMEDIATE) is not compatible with the one of the existing transaction (none)',
        );

        await expect(
          sequelize.transaction({ ...commonOptions, readOnly: true }, async () => {
            /* noop */
          }),
        ).to.be.rejectedWith(
          'Requested a transaction in read-only mode, which is not compatible with the existing read/write transaction',
        );
      });
    });

    // sqlite cannot have more than one transaction at the same time, so separate is not available.
    if (dialectName !== 'sqlite3') {
      it('creates a new transaction if nestMode is set to "separate"', async () => {
        await sequelize.transaction(async transaction1 => {
          await sequelize.transaction(
            { transaction: transaction1, nestMode: TransactionNestMode.separate },
            async transaction2 => {
              expect(transaction2).to.not.equal(
                transaction1,
                'transaction1 and transaction2 should not be the same',
              );
              expect(transaction1.parent).to.equal(null, 'transaction1.parent should be null');
              expect(transaction2.parent).to.equal(null, 'transaction2.parent should be null');
            },
          );
        });
      });

      it('does not care about option compatibility when nestMode is set to "separate"', async () => {
        await sequelize.transaction(async transaction1 => {
          await sequelize.transaction(
            {
              transaction: transaction1,
              nestMode: TransactionNestMode.separate,
              type: sequelize.dialect.supports.startTransaction.transactionType
                ? TransactionType.EXCLUSIVE
                : undefined,
              isolationLevel: IsolationLevel.READ_UNCOMMITTED,
              constraintChecking: sequelize.dialect.supports.constraints.deferrable
                ? ConstraintChecking.DEFERRED
                : undefined,
              readOnly: true,
            },
            async () => {
              /* noop */
            },
          );
        });
      });
    }

    it(`defaults nestMode to sequelize's defaultTransactionNestMode option`, async () => {
      const customSequelize = await createSingleTransactionalTestSequelizeInstance(sequelize, {
        defaultTransactionNestMode: TransactionNestMode.savepoint,
      });

      await customSequelize.transaction(async transaction1 => {
        await customSequelize.transaction({ transaction: transaction1 }, async transaction2 => {
          expect(transaction2).to.not.equal(
            transaction1,
            'transaction1 and transaction2 should not be the same',
          );
          expect(transaction2.parent).to.equal(
            transaction1,
            'transaction2.parent should be transaction1',
          );
        });
      });
    });
  });

  describe('Isolation Levels', () => {
    setResetMode('truncate');
    const vars = beforeAll2(async () => {
      const transactionSequelize = await createMultiTransactionalTestSequelizeInstance(sequelize);

      class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
        @Attribute(DataTypes.STRING)
        @NotNull
        declare name: string;

        @Attribute(DataTypes.INTEGER)
        @NotNull
        declare age: number;
      }

      transactionSequelize.addModels([User]);

      await transactionSequelize.sync({ force: true });

      return { transactionSequelize, User };
    });

    after(async () => {
      return vars.transactionSequelize.close();
    });

    beforeEach(async () => {
      await vars.User.create({ name: 'John Doe', age: 21 });
    });

    if (sequelize.dialect.supports.settingIsolationLevelDuringTransaction) {
      it('should allow setting the isolation level during a transaction', async () => {
        const { User, transactionSequelize } = vars;

        await transactionSequelize.transaction(async transaction => {
          await transaction.setIsolationLevel(IsolationLevel.READ_UNCOMMITTED);
          await User.update({ age: 22 }, { where: { name: 'John Doe' }, transaction });
        });

        if (dialectName !== 'sqlite3') {
          await transactionSequelize.transaction(async transaction => {
            await transaction.setIsolationLevel(IsolationLevel.READ_COMMITTED);
            const johnDoe = await User.findOne({ where: { name: 'John Doe' }, transaction });
            assert(johnDoe, 'John Doe should exist');
            expect(johnDoe.age).to.equal(22);
          });

          await transactionSequelize.transaction(async transaction => {
            await transaction.setIsolationLevel(IsolationLevel.REPEATABLE_READ);
            const users = await User.findAll({ transaction });
            expect(users.length).to.equal(1);
            expect(users[0].name).to.equal('John Doe');
            expect(users[0].age).to.equal(22);
          });
        }

        await transactionSequelize.transaction(async transaction => {
          await transaction.setIsolationLevel(IsolationLevel.SERIALIZABLE);
          await User.create({ name: 'Jane Doe', age: 21 }, { transaction });
        });
      });
    }

    // SQLite only supports read uncommitted and serializable.
    if (dialectName !== 'sqlite3') {
      it('should read the most recent committed rows when using the READ COMMITTED isolation level', async () => {
        const { User, transactionSequelize } = vars;

        await transactionSequelize.transaction(
          { isolationLevel: IsolationLevel.READ_COMMITTED },
          async transaction => {
            const users0 = await User.findAll({ transaction });
            expect(users0).to.have.lengthOf(1);
            await User.create({ name: 'Jane Doe', age: 21 }); // Create a User outside of the transaction
            const users = await User.findAll({ transaction });
            expect(users).to.have.lengthOf(2); // We SHOULD see the created user inside the transaction
          },
        );
      });
    }

    // These dialects do not allow dirty reads with isolation level "READ UNCOMMITTED".
    if (!['postgres', 'sqlite3', 'oracle'].includes(dialectName)) {
      it('should allow dirty read with isolation level "READ UNCOMMITTED"', async () => {
        const { User, transactionSequelize } = vars;
        const t1 = await transactionSequelize.startUnmanagedTransaction({
          isolationLevel: IsolationLevel.READ_UNCOMMITTED,
        });

        try {
          await User.update({ age: 22 }, { where: { name: 'John Doe' }, transaction: t1 });
          await transactionSequelize.transaction(
            { isolationLevel: IsolationLevel.READ_UNCOMMITTED },
            async transaction => {
              const johnDoe = await User.findOne({ where: { name: 'John Doe' }, transaction });
              assert(johnDoe, 'John Doe should exist');
              expect(johnDoe.age).to.equal(22);
            },
          );
        } finally {
          await t1.rollback();
          const johnDoe = await User.findOne({ where: { name: 'John Doe' } });
          assert(johnDoe, 'John Doe should exist');
          expect(johnDoe.age).to.equal(21);
        }
      });
    }

    // SQLite only supports read uncommitted and serializable.
    if (dialectName !== 'sqlite3') {
      it('should prevent dirty read with isolation level "READ COMMITTED"', async () => {
        const { User, transactionSequelize } = vars;
        const t1 = await transactionSequelize.startUnmanagedTransaction({
          isolationLevel: IsolationLevel.READ_COMMITTED,
        });

        try {
          await User.update({ age: 22 }, { where: { name: 'John Doe' }, transaction: t1 });
          await transactionSequelize.transaction(
            { isolationLevel: IsolationLevel.READ_COMMITTED },
            async transaction => {
              const johnDoe = await User.findOne({ where: { name: 'John Doe' }, transaction });
              assert(johnDoe, 'John Doe should exist');
              expect(johnDoe.age).to.equal(21);
            },
          );
        } finally {
          await t1.rollback();
          const johnDoe = await User.findOne({ where: { name: 'John Doe' } });
          assert(johnDoe, 'John Doe should exist');
          expect(johnDoe.age).to.equal(21);
        }
      });
    }

    // SQLite only supports read uncommitted and serializable.
    if (dialectName !== 'sqlite3') {
      it('should allow non-repeatable read with isolation level "READ COMMITTED"', async () => {
        const { User, transactionSequelize } = vars;
        const t1 = await transactionSequelize.startUnmanagedTransaction({
          isolationLevel: IsolationLevel.READ_COMMITTED,
        });

        try {
          const johnDoe = await User.findOne({ where: { name: 'John Doe' }, transaction: t1 });
          assert(johnDoe, 'John Doe should exist');
          expect(johnDoe.name).to.equal('John Doe');
          expect(johnDoe.age).to.equal(21);

          await transactionSequelize.transaction(
            { isolationLevel: IsolationLevel.READ_COMMITTED },
            async transaction => {
              await User.update({ age: 22 }, { where: { name: 'John Doe' }, transaction });
            },
          );

          const johnDoe1 = await User.findOne({ where: { name: 'John Doe' }, transaction: t1 });
          assert(johnDoe1, 'John Doe should exist');
          expect(johnDoe1.name).to.equal('John Doe');
          expect(johnDoe1.age).to.equal(22);
          await t1.commit();
        } catch (error) {
          await t1.rollback();
          throw error;
        }
      });
    }

    // These dialects do not allow phantom reads with isolation level "REPEATABLE READ" as they use snapshot rather than locking.
    if (['mariadb', 'mysql', 'postgres', 'oracle'].includes(dialectName)) {
      it('should not read newly committed rows when using the REPEATABLE READ isolation level', async () => {
        const { User, transactionSequelize } = vars;

        await transactionSequelize.transaction(
          { isolationLevel: IsolationLevel.REPEATABLE_READ },
          async transaction => {
            const users0 = await User.findAll({ transaction });
            expect(users0).to.have.lengthOf(1);

            await User.create({ name: 'Jane Doe', age: 21 }); // Create a User outside of the transaction
            const users = await User.findAll({ transaction });
            expect(users).to.have.lengthOf(1); // We SHOULD NOT see the created user inside the transaction
          },
        );
      });
      // SQLite only supports read uncommitted and serializable.
    } else if (dialectName !== 'sqlite3') {
      it('should allow phantom read with isolation level "REPEATABLE READ"', async () => {
        const { User, transactionSequelize } = vars;
        const t1 = await transactionSequelize.startUnmanagedTransaction({
          isolationLevel: IsolationLevel.REPEATABLE_READ,
        });

        try {
          const users = await User.findAll({ transaction: t1 });
          expect(users.length).to.equal(1);
          expect(users[0].name).to.equal('John Doe');
          expect(users[0].age).to.equal(21);

          await transactionSequelize.transaction(
            { isolationLevel: IsolationLevel.REPEATABLE_READ },
            async transaction => {
              await User.create({ name: 'Jane Doe', age: 21 }, { transaction });
            },
          );

          const users2 = await User.findAll({ transaction: t1 });
          expect(users2.length).to.equal(2);
          expect(users2[0].name).to.equal('John Doe');
          expect(users2[0].age).to.equal(21);
          expect(users2[1].name).to.equal('Jane Doe');
          expect(users2[1].age).to.equal(21);
          await t1.commit();
        } catch (error) {
          await t1.rollback();
          throw error;
        }
      });
    }

    // PostgreSQL is excluded because it detects Serialization Failure on commit instead of acquiring locks on the read rows
    if (!['postgres', 'oracle'].includes(dialectName)) {
      it('should block updates after reading a row using SERIALIZABLE', async () => {
        const { User, transactionSequelize } = vars;
        const transactionSpy = sinon.spy();
        const transaction = await transactionSequelize.startUnmanagedTransaction({
          isolationLevel: IsolationLevel.SERIALIZABLE,
        });

        await User.findAll({ transaction });
        await Promise.all([
          // Update should not succeed before transaction has committed
          User.update({ age: 25 }, { where: { name: 'John Doe' } }).then(() => {
            expect(transactionSpy).to.have.been.called;
            expect(transaction.finished).to.equal('commit');
          }),

          delay(4000)
            .then(transactionSpy)
            .then(async () => transaction.commit()),
        ]);
      });
    }
  });

  describe('Transaction#commit', () => {
    it('returns a promise that resolves once the transaction has been committed', async () => {
      const t = await sequelize.startUnmanagedTransaction();

      await expect(t.commit()).to.eventually.equal(undefined);
    });

    // we cannot close a sqlite connection, but there also cannot be a network error with sqlite.
    // so this test is not necessary for that dialect.
    if (dialectName !== 'sqlite3') {
      it('does not pollute the pool with broken connections if commit fails', async () => {
        const initialPoolSize = sequelize.pool.size;

        stubs.push(
          sinon
            .stub(sequelize.queryInterface, '_commitTransaction')
            .rejects(new Error('Oh no, an error!')),
        );

        const t = await sequelize.startUnmanagedTransaction();

        await expect(t.commit()).to.be.rejectedWith('Oh no, an error!');

        // connection should have been destroyed
        expect(sequelize.pool.size).to.eq(Math.max(0, initialPoolSize - 1));
      });
    }
  });

  describe('Transaction#rollback', () => {
    it('returns a promise that resolves once the transaction has been rolled back', async () => {
      const t = await sequelize.startUnmanagedTransaction();

      await expect(t.rollback()).to.eventually.equal(undefined);
    });

    // we cannot close a sqlite connection, but there also cannot be a network error with sqlite.
    // so this test is not necessary for that dialect.
    if (dialectName !== 'sqlite3') {
      it('does not pollute the pool with broken connections if the rollback fails', async () => {
        const initialPoolSize = sequelize.pool.size;

        stubs.push(
          sinon
            .stub(sequelize.queryInterface, '_rollbackTransaction')
            .rejects(new Error('Oh no, an error!')),
        );

        const t = await sequelize.startUnmanagedTransaction();

        await expect(t.rollback()).to.be.rejectedWith('Oh no, an error!');

        // connection should have been destroyed
        expect(sequelize.pool.size).to.eq(Math.max(0, initialPoolSize - 1));
      });
    }

    if (dialectName === 'mssql') {
      // SQL Server rolls back the whole transaction by itself when a conversion fails
      const rolledBackByServerQuery = `SELECT CONVERT(int, 'abc')`;

      it('resolves if SQL Server already rolled back the transaction', async () => {
        const afterRollback = sinon.stub();

        const t = await sequelize.startUnmanagedTransaction();
        t.afterRollback(afterRollback);
        const connection = t.getConnection() as MsSqlConnection;

        await expect(
          sequelize.query(rolledBackByServerQuery, { transaction: t }),
        ).to.be.rejectedWith('Conversion failed');
        await expect(t.rollback()).to.eventually.equal(undefined);

        expect(afterRollback).to.have.been.calledOnce;
        // connection should not have been destroyed
        expect(connection.closed).to.eq(false);
      });

      it('keeps the connection of a managed transaction that SQL Server already rolled back', async () => {
        const warn = sinon.stub(console, 'warn');
        stubs.push(warn);
        let connection: MsSqlConnection | undefined;

        await expect(
          sequelize.transaction(async transaction => {
            connection = transaction.getConnection() as MsSqlConnection;
            await sequelize.query(rolledBackByServerQuery, { transaction });
          }),
        ).to.be.rejectedWith('Conversion failed');

        expect(warn).not.to.have.been.called;
        expect(connection?.closed).to.eq(false);
      });

      it('rejects if SQL Server refuses to roll back an open transaction', async () => {
        const t = await sequelize.startUnmanagedTransaction();
        const connection = t.getConnection() as MsSqlConnection;

        // rolling back to a savepoint that does not exist fails and leaves the transaction open
        const rollbackTransaction = connection.rollbackTransaction.bind(connection);
        stubs.push(
          sinon
            .stub(connection, 'rollbackTransaction')
            .callsFake(callback => rollbackTransaction(callback, 'unknown')),
        );

        await expect(t.rollback()).to.be.rejectedWith('Cannot roll back unknown');

        // connection should have been destroyed
        expect(connection.closed).to.eq(true);
      });
    }
  });

  if (getTestDialect() !== 'sqlite3' && getTestDialect() !== 'db2') {
    it('works for long running transactions', async () => {
      const sequelize2 = await createSingleTransactionalTestSequelizeInstance(sequelize);

      interface IUser extends Model<InferAttributes<IUser>, InferCreationAttributes<IUser>> {
        name: string | null;
      }

      const User = sequelize2.define<IUser>(
        'User',
        {
          name: DataTypes.STRING,
        },
        { timestamps: false },
      );

      await sequelize2.sync({ force: true });
      const t = await sequelize2.startUnmanagedTransaction();

      let query: string;
      switch (getTestDialect()) {
        case 'postgres':
          query = 'select pg_sleep(2);';
          break;
        case 'sqlite3':
          query = 'select sqlite3_sleep(2000);';
          break;
        case 'mssql':
          query = "WAITFOR DELAY '00:00:02';";
          break;
        case 'oracle':
          query = 'BEGIN DBMS_SESSION.sleep(2); END;';
          break;
        default:
          query = 'select sleep(2);';
          break;
      }

      await sequelize2.query(query, { transaction: t });
      await User.create({ name: 'foo' });
      await sequelize2.query(query, { transaction: t });
      await t.commit();
      const users = await User.findAll();
      expect(users.length).to.equal(1);
      expect(users[0].name).to.equal('foo');
    });
  }

  describe('complex long running example', () => {
    it('works with promise syntax', async () => {
      const sequelize2 = await createSingleTransactionalTestSequelizeInstance(sequelize);
      const Test = sequelize2.define('Test', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        name: { type: DataTypes.STRING },
      });

      await sequelize2.sync({ force: true });
      const transaction = await sequelize2.startUnmanagedTransaction();
      expect(transaction).to.be.instanceOf(Transaction);

      await Test.create({ name: 'Peter' }, { transaction });

      await delay(1000);

      await transaction.commit();

      const count = await Test.count();
      expect(count).to.equal(1);
    });
  });

  describe('concurrency: having tables with uniqueness constraints', () => {
    it('triggers the error event for the second transactions', async () => {
      const sequelize2 = await createSingleTransactionalTestSequelizeInstance(sequelize);

      const User = sequelize2.define(
        'User',
        {
          name: { type: DataTypes.STRING, unique: true },
        },
        {
          timestamps: false,
        },
      );

      await User.sync({ force: true });

      const t1 = await sequelize2.startUnmanagedTransaction();
      const t2 = await sequelize2.startUnmanagedTransaction();
      await User.create({ name: 'omnom' }, { transaction: t1 });

      await Promise.all([
        (async () => {
          try {
            await expect(User.create({ name: 'omnom' }, { transaction: t2 })).to.be.rejectedWith(
              UniqueConstraintError,
            );
          } finally {
            await t2.rollback();
          }
        })(),

        delay(100).then(async () => {
          return t1.commit();
        }),
      ]);
    });
  });

  describe('queries that share a connection', () => {
    if (sequelize.dialect.supports.concurrentQueriesPerConnection) {
      return;
    }

    async function defineUser() {
      const transactionSequelize = await createSingleTransactionalTestSequelizeInstance(sequelize);
      const User = transactionSequelize.define('User', { name: DataTypes.STRING });
      await User.sync({ force: true });

      return { transactionSequelize, User };
    }

    // `during` runs inside each query, before it reaches the driver.
    function countRunningQueries(
      during?: (sql: string, query: InstanceType<typeof sequelize.dialect.Query>) => unknown,
    ) {
      const { Query } = sequelize.dialect;
      const run = Query.prototype.run;
      const queries = { running: 0, maxRunning: 0 };

      stubs.push(
        sinon.stub(Query.prototype, 'run').callsFake(async function fakeRun(
          this: InstanceType<typeof Query>,
          ...args
        ) {
          queries.running++;
          queries.maxRunning = Math.max(queries.maxRunning, queries.running);
          try {
            await during?.(args[0], this);

            return await run.apply(this, args);
          } finally {
            queries.running--;
          }
        }),
      );

      return queries;
    }

    it('runs parallel queries on one transaction one at a time', async () => {
      const { transactionSequelize, User } = await defineUser();
      const queries = countRunningQueries();

      await transactionSequelize.transaction(async transaction => {
        await Promise.all([
          User.findAll({ transaction }),
          User.count({ transaction }),
          User.findOne({ transaction }),
        ]);
      });

      expect(queries.maxRunning).to.equal(1);
    });

    it('runs findAndCountAll on one transaction one query at a time', async () => {
      const { transactionSequelize, User } = await defineUser();
      const queries = countRunningQueries();

      await transactionSequelize.transaction(async transaction => {
        await User.findAndCountAll({ transaction });
      });

      expect(queries.maxRunning).to.equal(1);
    });

    it('sends queries on one connection at once if the driver pipelines them', async () => {
      // pg-native cannot connect with `pipeline`, because we set up the connection with several statements in one query
      if (process.env.DIALECT !== 'postgres' && dialectName !== 'mysql') {
        return;
      }

      const pipelineSequelize = await createSingleTransactionalTestSequelizeInstance(sequelize, {
        [dialectName === 'postgres' ? 'pipeline' : 'pipelining']: true,
      });
      const queries = countRunningQueries();

      await pipelineSequelize.withConnection(async connection => {
        await Promise.all([
          pipelineSequelize.query('SELECT 1', { connection }),
          pipelineSequelize.query('SELECT 2', { connection }),
        ]);
      });

      expect(queries.maxRunning).to.equal(2);
    });

    it('keeps running queries on a connection after one fails', async () => {
      const { transactionSequelize, User } = await defineUser();

      const [failed, counted] = await transactionSequelize.withConnection(async connection => {
        return Promise.allSettled([
          transactionSequelize.query('SELECT * FROM not_a_table', { connection }),
          User.count({ connection }),
        ]);
      });

      expect(failed.status).to.equal('rejected');
      expect(counted.status).to.equal('fulfilled');
    });

    // Runs findAll and then count on `transaction`. findAll rolls `rolledBack` back from inside its run, like the
    // mysql Query#run on a deadlock, while count waits behind it. count must be rejected without reaching the driver.
    async function rollBackFromARunningQuery(
      User: Awaited<ReturnType<typeof defineUser>>['User'],
      transaction: Transaction,
      rolledBack: Transaction,
    ) {
      const deadlock = new Error('deadlock');
      let runs = 0;
      let firstStarted!: () => void;
      let releaseFirst!: () => void;
      const started = new Promise<void>(resolve => {
        firstStarted = resolve;
      });
      const released = new Promise<void>(resolve => {
        releaseFirst = resolve;
      });

      countRunningQueries(async (sql, query) => {
        if (query.options.transaction !== transaction || !sql.includes('Users')) {
          return;
        }

        runs++;
        if (runs === 1) {
          firstStarted();
          await released;
          await runInsideQuery(rolledBack.getConnection(), async () => rolledBack.rollback());
          throw deadlock;
        }
      });

      const finding = User.findAll({ transaction });
      await started;
      const counting = User.count({ transaction });
      // count does no I/O before it joins the queue, so by the next macrotask it waits behind findAll
      await delay(10);
      releaseFirst();

      const [found, counted] = await Promise.allSettled([finding, counting]);

      assert(found.status === 'rejected' && counted.status === 'rejected');
      expect(found.reason).to.equal(deadlock);
      expect(counted.reason.message).to.contain('ended (rollback) while this query waited');
      expect(runs).to.equal(1);
    }

    it('lets a running query roll back its transaction, and does not run the queries waiting behind it', async () => {
      const { transactionSequelize, User } = await defineUser();
      const transaction = await transactionSequelize.startUnmanagedTransaction();
      const connection = transaction.getConnection();
      let hookQueried = false;

      // a hook that queries the connection while that ROLLBACK runs must not wait behind the query that sent it
      transactionSequelize.hooks.addListener('beforeQuery', async () => {
        if (transaction.finished === 'rollback' && !hookQueried) {
          hookQueried = true;
          await User.count({ connection, transaction: null });
        }
      });

      await rollBackFromARunningQuery(User, transaction, transaction);

      expect(hookQueried).to.equal(true);
    });

    it('does not run a query waiting on a savepoint that a running query rolled back', async () => {
      if (!sequelize.dialect.supports.savepoints) {
        return;
      }

      const { transactionSequelize, User } = await defineUser();
      const transaction = await transactionSequelize.startUnmanagedTransaction();
      const savepoint = await transactionSequelize.startUnmanagedTransaction({ transaction });

      await rollBackFromARunningQuery(User, savepoint, savepoint);

      // the transaction around the savepoint keeps working
      expect(await User.count({ transaction })).to.equal(0);
      await transaction.rollback();
    });

    it('does not run a query waiting on a savepoint whose parent transaction was rolled back', async () => {
      if (!sequelize.dialect.supports.savepoints) {
        return;
      }

      const { transactionSequelize, User } = await defineUser();
      const transaction = await transactionSequelize.startUnmanagedTransaction();
      const savepoint = await transactionSequelize.startUnmanagedTransaction({ transaction });

      await rollBackFromARunningQuery(User, savepoint, transaction);
    });

    it('queues a query sent from a logging callback', async () => {
      const { transactionSequelize, User } = await defineUser();
      const queries = countRunningQueries();
      const pending: Array<Promise<number>> = [];

      await transactionSequelize.transaction(async transaction => {
        await User.findAll({
          transaction,
          logging: () => {
            pending.push(User.count({ transaction }), User.count({ transaction }));
          },
        });
        await Promise.all(pending);
      });

      expect(pending).to.have.length(2);
      expect(queries.maxRunning).to.equal(1);
    });
  });
});
