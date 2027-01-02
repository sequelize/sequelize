import type {
  BelongsToManyAddAssociationMixin,
  BelongsToManyGetAssociationsMixin,
  BelongsToManyRemoveAssociationMixin,
  BelongsToManyRemoveAssociationsMixin,
  BelongsToManySetAssociationsMixin,
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Model,
  ModelStatic,
  NonAttribute,
  Sequelize,
} from '@sequelize/core';
import { DataTypes } from '@sequelize/core';
import { expect } from 'chai';
import {
  createSequelizeInstance,
  destroySequelizeAfterTest,
  getTestDialect,
  rand,
  sequelize,
} from '../../support.js';

const dialect = getTestDialect();

if (dialect.startsWith('postgres')) {
  describe('[POSTGRES Specific] associations', () => {
    describe('many-to-many', () => {
      describe('where tables have the same prefix', () => {
        it('should create a table wp_table1wp_table2s', () => {
          const Table2 = sequelize.define('wp_table2', { foo: DataTypes.STRING });

          const Table1 = sequelize.define('wp_table1', { foo: DataTypes.STRING });

          Table1.belongsToMany(Table2, { through: 'wp_table1swp_table2s' });
          Table2.belongsToMany(Table1, { through: 'wp_table1swp_table2s' });

          expect(sequelize.models.get('wp_table1swp_table2s')).to.exist;
        });
      });

      describe('when join table name is specified', () => {
        beforeEach(() => {
          const Table2 = sequelize.define('ms_table1', { foo: DataTypes.STRING });

          const Table1 = sequelize.define('ms_table2', { foo: DataTypes.STRING });

          Table1.belongsToMany(Table2, { through: 'table1_to_table2' });
          Table2.belongsToMany(Table1, { through: 'table1_to_table2' });
        });

        it('should not use a combined name', () => {
          expect(sequelize.models.get('ms_table1sms_table2s')).not.to.exist;
        });

        it('should use the specified name', () => {
          expect(sequelize.models.get('table1_to_table2')).to.exist;
        });
      });

      describe('correctly generates joins for nested includes', () => {
        let minifiedSequelize: Sequelize;
        let CustomerLocation: ModelStatic;

        interface CustomerModel extends Model<
          InferAttributes<CustomerModel>,
          InferCreationAttributes<CustomerModel>
        > {
          id: CreationOptional<number>;
          name: string | null;
          locations?: NonAttribute<LocationModel[]>;
        }

        let Customer: ModelStatic<CustomerModel>;

        interface LocationModel extends Model<
          InferAttributes<LocationModel>,
          InferCreationAttributes<LocationModel>
        > {
          id: CreationOptional<number>;
          name: string | null;
          getCustomers: BelongsToManyGetAssociationsMixin<CustomerModel>;
          customers?: NonAttribute<CustomerModel[]>;
          systems?: NonAttribute<SystemModel[]>;
        }

        let Location: ModelStatic<LocationModel>;

        interface SystemModel extends Model<
          InferAttributes<SystemModel>,
          InferCreationAttributes<SystemModel>
        > {
          id: CreationOptional<number>;
          name: string | null;
          locationId: number | null;
          location?: NonAttribute<LocationModel>;
        }

        let System: ModelStatic<SystemModel>;

        interface FuelDeliveryModel extends Model<
          InferAttributes<FuelDeliveryModel>,
          InferCreationAttributes<FuelDeliveryModel>
        > {
          id: CreationOptional<number>;
          product: string | null;
          systemId: number | null;
          system?: NonAttribute<SystemModel>;
        }

        let FuelDelivery: ModelStatic<FuelDeliveryModel>;
        let firstCustomer: CustomerModel;
        let secondCustomer: CustomerModel;
        let locationInstance: LocationModel;
        let systemInstance: SystemModel;
        let deliveryInstance: FuelDeliveryModel;

        beforeEach(async () => {
          // Shared setup for nested include tests
          minifiedSequelize = createSequelizeInstance({
            minifyAliases: true,
            define: {
              timestamps: false,
            },
          });
          destroySequelizeAfterTest(minifiedSequelize);

          CustomerLocation = minifiedSequelize.define(
            'CustomerLocation',
            {
              customerId: {
                type: DataTypes.INTEGER,
                primaryKey: true,
                allowNull: false,
              },
              locationId: {
                type: DataTypes.INTEGER,
                primaryKey: true,
                allowNull: false,
              },
              relationType: DataTypes.TEXT,
              endAt: {
                type: DataTypes.DATE(6),
                allowNull: true,
              },
            },
            {
              indexes: [
                {
                  fields: ['endAt'],
                },
              ],
            },
          );

          Customer = minifiedSequelize.define<CustomerModel>('Customer', {
            id: {
              type: DataTypes.INTEGER,
              autoIncrement: true,
              primaryKey: true,
            },
            name: DataTypes.TEXT,
          });

          Location = minifiedSequelize.define<LocationModel>('Location', {
            id: {
              type: DataTypes.INTEGER,
              autoIncrement: true,
              primaryKey: true,
            },
            name: DataTypes.TEXT,
          });

          System = minifiedSequelize.define<SystemModel>('System', {
            id: {
              type: DataTypes.INTEGER,
              autoIncrement: true,
              primaryKey: true,
            },
            name: DataTypes.TEXT,
            locationId: DataTypes.INTEGER,
          });

          FuelDelivery = minifiedSequelize.define<FuelDeliveryModel>('FuelDelivery', {
            id: {
              type: DataTypes.INTEGER,
              autoIncrement: true,
              primaryKey: true,
            },
            product: DataTypes.TEXT,
            systemId: DataTypes.INTEGER,
          });

          Location.hasMany(System, { as: 'systems', foreignKey: 'locationId' });
          System.belongsTo(Location, { as: 'location', foreignKey: 'locationId' });

          Location.belongsToMany(Customer, {
            as: 'customers',
            through: {
              model: CustomerLocation,
              scope: { endAt: null },
            },
            foreignKey: 'locationId',
            otherKey: 'customerId',
            inverse: {
              as: 'locations',
            },
          });

          System.hasMany(FuelDelivery, { as: 'fuelDeliveries', foreignKey: 'systemId' });
          FuelDelivery.belongsTo(System, { as: 'system', foreignKey: 'systemId' });

          await minifiedSequelize.sync({ force: true });

          firstCustomer = await Customer.create({ name: 'Propane Delivery Co' });
          secondCustomer = await Customer.create({ name: 'Kozy Operations Inc' });
          locationInstance = await Location.create({ name: 'Fuel Depot' });

          await CustomerLocation.create({
            customerId: firstCustomer.id,
            locationId: locationInstance.id,
            relationType: 'primary',
          });

          await CustomerLocation.create({
            customerId: secondCustomer.id,
            locationId: locationInstance.id,
            relationType: 'secondary',
          });

          systemInstance = await System.create({
            name: 'Kozy Operations Inc',
            locationId: locationInstance.id,
          });

          deliveryInstance = await FuelDelivery.create({
            product: 'Propane',
            systemId: systemInstance.id,
          });
        });

        it('loads customers from nested required includes', async () => {
          const delivery = await FuelDelivery.findByPk(deliveryInstance.id, {
            include: [
              {
                association: 'system',
                required: true,
                include: [
                  {
                    association: 'location',
                    required: true,
                    include: [
                      {
                        association: 'customers',
                        required: true,
                      },
                    ],
                  },
                ],
              },
            ],
            rejectOnEmpty: true,
          });

          expect(delivery).to.not.be.null;
          expect(delivery.system).to.not.be.undefined;
          expect(delivery.system!.location).to.not.be.undefined;

          const customers = delivery.system!.location!.customers;
          expect(customers).to.not.be.undefined;
          expect(customers).to.have.length(2);
          expect(customers!.map(customer => customer.id)).to.have.members([
            firstCustomer.id,
            secondCustomer.id,
          ]);
        });

        it('loads nested customers from the inverse association tree', async () => {
          await FuelDelivery.findByPk(deliveryInstance.id, {
            include: [
              {
                association: 'system',
                required: true,
                include: [
                  {
                    association: 'location',
                    required: true,
                    include: [
                      {
                        association: 'customers',
                        required: true,
                      },
                    ],
                  },
                ],
              },
            ],
          });

          const customer = await Customer.findOne({
            include: [
              {
                association: 'locations',
                include: [
                  {
                    association: 'customers',
                  },
                ],
              },
            ],
            order: [['id', 'ASC']],
            rejectOnEmpty: true,
          });

          expect(customer).to.not.be.null;

          const locations = customer.locations ?? [];
          expect(locations.length).to.be.greaterThan(0);

          const nestedCustomers = locations[0].customers ?? [];
          expect(nestedCustomers.length).to.be.greaterThan(0);
          expect(nestedCustomers.map(entry => entry.id)).to.include(firstCustomer.id);
        });

        it('supports deeply nested includes with repeated alias chains', async () => {
          const delivery = await FuelDelivery.findByPk(deliveryInstance.id, {
            include: [
              {
                association: 'system',
                include: [
                  {
                    association: 'location',
                    include: [
                      {
                        association: 'customers',
                        required: true,
                        include: [
                          {
                            association: 'locations',
                            required: false,
                            include: [
                              {
                                association: 'systems',
                                where: { name: 'Kozy Operations Inc' },
                                required: true,
                                include: [
                                  {
                                    association: 'location',
                                    include: [
                                      {
                                        association: 'customers',
                                        required: false,
                                        include: [
                                          {
                                            association: 'locations',
                                            required: false,
                                            include: [
                                              {
                                                association: 'systems',
                                                where: { name: 'Kozy Operations Inc' },
                                                required: false,
                                              },
                                            ],
                                          },
                                        ],
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
            rejectOnEmpty: true,
          });

          expect(delivery).to.not.be.null;
          expect(delivery.system).to.not.be.undefined;
          expect(delivery.system!.location).to.not.be.undefined;

          const customers = delivery.system!.location!.customers ?? [];
          expect(customers).to.have.length(2);

          const newFirstCustomer = customers[0];
          expect(newFirstCustomer.locations).to.not.be.undefined;
          const firstLocation = newFirstCustomer.locations?.[0];
          expect(firstLocation).to.not.be.undefined;
          expect(firstLocation!.systems).to.not.be.undefined;
          expect(firstLocation!.systems?.[0]?.name).to.equal('Kozy Operations Inc');

          const deepestSystems =
            firstLocation!.systems?.[0]?.location?.customers?.[0]?.locations?.[0]?.systems;
          expect(deepestSystems).to.not.be.undefined;
          expect(deepestSystems?.[0]?.name).to.equal('Kozy Operations Inc');
        });

        it('keeps nested required includes when applying a limit', async () => {
          const delivery = await FuelDelivery.findByPk(deliveryInstance.id, {
            include: [
              {
                association: 'system',
                include: [
                  {
                    association: 'location',
                    include: [
                      {
                        association: 'customers',
                        required: true,
                        include: [
                          {
                            association: 'locations',
                            required: false,
                            include: [
                              {
                                association: 'systems',
                                where: { name: 'Kozy Operations Inc' },
                                required: true,
                                include: [
                                  {
                                    association: 'location',
                                    include: [
                                      {
                                        association: 'customers',
                                        required: false,
                                        include: [
                                          {
                                            association: 'locations',
                                            required: true,
                                            include: [
                                              {
                                                association: 'systems',
                                                where: { name: 'Kozy Operations Inc' },
                                                required: false,
                                              },
                                            ],
                                          },
                                        ],
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
            rejectOnEmpty: true,
          });

          expect(delivery).to.not.be.null;
          expect(delivery.system).to.not.be.undefined;
          expect(delivery.system!.location).to.not.be.undefined;

          const customers = delivery.system!.location!.customers ?? [];
          expect(customers).to.have.length(2);

          const newFirstCustomer = customers[0];
          expect(newFirstCustomer.locations).to.not.be.undefined;
          const firstLocation = newFirstCustomer.locations?.[0];
          expect(firstLocation).to.not.be.undefined;
          expect(firstLocation!.systems).to.not.be.undefined;
          expect(firstLocation!.systems?.[0]?.name).to.equal('Kozy Operations Inc');

          const deepestSystems =
            firstLocation!.systems?.[0]?.location?.customers?.[0]?.locations?.[0]?.systems;
          expect(deepestSystems).to.not.be.undefined;
          expect(deepestSystems?.[0]?.name).to.equal('Kozy Operations Inc');
        });

        it('should still work with nested includes and no subquery', async () => {
          const customers = await locationInstance.getCustomers({
            subQuery: false,
            include: [
              {
                association: 'locations',
                required: false,
                include: [
                  {
                    association: 'customers',
                    required: true,
                    include: [
                      {
                        association: 'locations',
                        required: false,
                        include: [
                          {
                            association: 'customers',
                            required: false,
                            include: [
                              {
                                association: 'locations',
                                required: true,
                                include: [
                                  {
                                    association: 'customers',
                                    required: true,
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
            order: [['id', 'ASC']],
          });

          expect(customers).to.have.length(2);
          expect(customers[0].locations?.[0]?.customers?.map(customer => customer.id)).to.include(
            firstCustomer.id,
          );
          expect(
            customers[0].locations?.[0]?.customers?.[0]?.locations?.[0]?.customers?.map(
              customer => customer.id,
            ),
          ).to.include(firstCustomer.id);
          expect(
            customers[0].locations?.[0]?.customers?.[0]?.locations?.[0]?.customers?.map(
              customer => customer.id,
            ),
          ).to.include(secondCustomer.id);
        });
      });
    });

    describe('HasMany', () => {
      interface UserModel extends Model<
        InferAttributes<UserModel>,
        InferCreationAttributes<UserModel>
      > {
        name: string | null;
        getTasks: BelongsToManyGetAssociationsMixin<Model>;
        setTasks: BelongsToManySetAssociationsMixin<Model, number>;
        addTask: BelongsToManyAddAssociationMixin<Model, number>;
        removeTask: BelongsToManyRemoveAssociationMixin<Model, number>;
        removeTasks: BelongsToManyRemoveAssociationsMixin<Model, number>;
      }

      let user: UserModel;
      let tasks: Model[];

      beforeEach(async () => {
        const User = sequelize.define<UserModel>(`User${rand()}`, { name: DataTypes.STRING });
        const Task = sequelize.define(`Task${rand()}`, { name: DataTypes.STRING });

        User.belongsToMany(Task, { as: 'Tasks', through: 'UserTasks', inverse: { as: 'Users' } });

        await sequelize.sync({ force: true });
        user = await User.create({ name: 'User' });
        tasks = await Promise.all(
          ['Task1', 'Task2', 'Task3', 'Task4', 'Task5'].map(async name => Task.create({ name })),
        );
      });

      it('should correctly add an association to the dao', async () => {
        expect(await user.getTasks()).to.have.length(0);
        await user.addTask(tasks[0]);
        expect(await user.getTasks()).to.have.length(1);
      });

      it('should correctly remove associated objects', async () => {
        expect(await user.getTasks()).to.have.length(0);
        await user.setTasks(tasks);
        expect(await user.getTasks()).to.have.length(5);
        await user.removeTask(tasks[0]);
        expect(await user.getTasks()).to.have.length(4);
        await user.removeTasks([tasks[1], tasks[2]]);
        expect(await user.getTasks()).to.have.length(2);
      });
    });
  });
}
