import type {
  CreationOptional,
  ForeignKey,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from '@sequelize/core';
import { DataTypes, Model } from '@sequelize/core';
import { expect } from 'chai';
import { beforeAll2, sequelize, setResetMode } from '../support.js';

describe('Nested includes', () => {
  setResetMode('none');

  const vars = beforeAll2(async () => {
    class CustomerLocation extends Model<
      InferAttributes<CustomerLocation>,
      InferCreationAttributes<CustomerLocation>
    > {
      declare customerId: number;
      declare locationId: number;
      declare relationType: string | null;
      declare endAt: CreationOptional<Date | null>;
    }

    class Customer extends Model<InferAttributes<Customer>, InferCreationAttributes<Customer>> {
      declare id: CreationOptional<number>;
      declare name: string;
      declare locations?: NonAttribute<Location[]>;
    }

    class Location extends Model<InferAttributes<Location>, InferCreationAttributes<Location>> {
      declare id: CreationOptional<number>;
      declare name: string;
      declare customers?: NonAttribute<Customer[]>;
      declare systems?: NonAttribute<System[]>;
    }

    class System extends Model<InferAttributes<System>, InferCreationAttributes<System>> {
      declare id: CreationOptional<number>;
      declare name: string;
      declare locationId: ForeignKey<number | null>;
      declare location?: NonAttribute<Location>;
    }

    class Delivery extends Model<InferAttributes<Delivery>, InferCreationAttributes<Delivery>> {
      declare id: CreationOptional<number>;
      declare product: string;
      declare systemId: ForeignKey<number | null>;
      declare system?: NonAttribute<System>;
    }

    CustomerLocation.init(
      {
        customerId: { type: DataTypes.INTEGER, primaryKey: true },
        locationId: { type: DataTypes.INTEGER, primaryKey: true },
        relationType: DataTypes.STRING,
        endAt: DataTypes.DATE,
      },
      { sequelize, timestamps: false },
    );
    Customer.init({ name: DataTypes.STRING }, { sequelize, timestamps: false });
    Location.init({ name: DataTypes.STRING }, { sequelize, timestamps: false });
    System.init({ name: DataTypes.STRING }, { sequelize, timestamps: false });
    Delivery.init({ product: DataTypes.STRING }, { sequelize, timestamps: false });

    Location.hasMany(System, { as: 'systems', foreignKey: 'locationId', inverse: 'location' });
    System.hasMany(Delivery, { as: 'deliveries', foreignKey: 'systemId', inverse: 'system' });
    Location.belongsToMany(Customer, {
      as: 'customers',
      through: { model: CustomerLocation, scope: { endAt: null } },
      foreignKey: 'locationId',
      otherKey: 'customerId',
      inverse: { as: 'locations' },
    });

    await sequelize.sync({ force: true });

    const [customer1, customer2, formerCustomer] = await Promise.all(
      ['Propane Delivery Co', 'Kozy Operations Inc', 'Former customer'].map(async name =>
        Customer.create({ name }),
      ),
    );
    const location = await Location.create({ name: 'Fuel Depot' });
    await CustomerLocation.bulkCreate([
      { customerId: customer1.id, locationId: location.id, relationType: 'primary' },
      { customerId: customer2.id, locationId: location.id, relationType: 'secondary' },
      { customerId: formerCustomer.id, locationId: location.id, endAt: new Date() },
    ]);
    const system = await System.create({ name: 'Main system', locationId: location.id });
    await Delivery.create({ product: 'Propane', systemId: system.id });
    await Delivery.create({ product: 'Without system' });

    return { Customer, Delivery, customerIds: [customer1.id, customer2.id] };
  });

  function getCustomerIds(location: { customers?: Array<{ id: number }> } | undefined) {
    return location?.customers?.map(customer => customer.id);
  }

  for (const limit of [undefined, 1]) {
    describe(limit ? 'with limit' : 'without limit', () => {
      it('supports required includes', async () => {
        const deliveries = await vars.Delivery.findAll({
          include: [
            {
              association: 'system',
              required: true,
              include: [
                {
                  association: 'location',
                  required: true,
                  include: [{ association: 'customers', required: true }],
                },
              ],
            },
          ],
          order: ['id'],
          limit,
        });

        expect(deliveries.map(delivery => delivery.product)).to.deep.equal(['Propane']);
        expect(getCustomerIds(deliveries[0].system?.location)).to.have.members(vars.customerIds);
      });

      it('supports an include of the inverse association', async () => {
        const customers = await vars.Customer.findAll({
          include: [{ association: 'locations', include: ['customers'] }],
          order: ['id'],
          limit,
        });

        expect(customers).to.have.length(limit ?? 3);
        expect(getCustomerIds(customers[0].locations?.[0])).to.have.members(vars.customerIds);
      });

      for (const required of [true, false]) {
        it(`supports the same associations at several levels, with required: ${required} at the deepest level`, async () => {
          const deliveries = await vars.Delivery.findAll({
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
                                where: { name: 'Main system' },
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
                                            required,
                                            include: [
                                              {
                                                association: 'systems',
                                                where: { name: 'Main system' },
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
            where: { product: 'Propane' },
            order: ['id'],
            limit,
            minifyAliases: true,
          });

          expect(deliveries).to.have.length(1);
          const location1 = deliveries[0].system?.location;
          expect(getCustomerIds(location1)).to.have.members(vars.customerIds);

          for (const customer of location1!.customers!) {
            const system = customer.locations?.[0].systems?.[0];
            expect(system?.name).to.equal('Main system');
            expect(getCustomerIds(system?.location)).to.have.members(vars.customerIds);

            for (const nestedCustomer of system!.location!.customers!) {
              expect(nestedCustomer.locations?.[0].systems?.[0].name).to.equal('Main system');
            }
          }
        });
      }
    });
  }

  it('supports the same associations at several levels with subQuery: false', async () => {
    const customers = await vars.Customer.findAll({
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
                          include: [{ association: 'customers', required: true }],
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
      order: ['id'],
      minifyAliases: true,
    });

    expect(customers).to.have.length(3);
    const location1 = customers[0].locations?.[0];
    expect(getCustomerIds(location1)).to.have.members(vars.customerIds);
    const location2 = location1?.customers?.[0].locations?.[0];
    expect(getCustomerIds(location2)).to.have.members(vars.customerIds);
    expect(getCustomerIds(location2?.customers?.[0].locations?.[0])).to.have.members(
      vars.customerIds,
    );
  });
});
