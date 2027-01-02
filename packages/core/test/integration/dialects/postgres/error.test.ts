import type { ModelStatic } from '@sequelize/core';
import { DataTypes, ExclusionConstraintError } from '@sequelize/core';
import { expect } from 'chai';
import { getTestDialect, sequelize } from '../../support.js';

const dialect = getTestDialect();

if (dialect.startsWith('postgres')) {
  describe('[POSTGRES Specific] ExclusionConstraintError', () => {
    let Booking: ModelStatic;

    const constraintName = 'overlap_period';
    beforeEach(async () => {
      Booking = sequelize.define('Booking', {
        roomNo: DataTypes.INTEGER,
        period: DataTypes.RANGE(DataTypes.DATE),
      });

      await Booking.sync({ force: true });

      await sequelize.query(
        `ALTER TABLE "${Booking.tableName}" ADD CONSTRAINT ${constraintName} EXCLUDE USING gist ("roomNo" WITH =, period WITH &&)`,
      );
    });

    it('should contain error specific properties', () => {
      const errDetails = {
        message: 'Exclusion constraint error',
        constraint: 'constraint_name',
        fields: { field1: 1, field2: '[123,321)' },
        table: 'table_name',
        cause: Object.assign(new Error('Test error'), { sql: '' }),
      };
      const err = new ExclusionConstraintError(errDetails);

      expect(err).to.deep.include(errDetails);
    });

    it('should throw ExclusionConstraintError when "period" value overlaps existing', async () => {
      await Booking.create({
        roomNo: 1,
        guestName: 'Incognito Visitor',
        period: [new Date(2015, 0, 1), new Date(2015, 0, 3)],
      });

      await expect(
        Booking.create({
          roomNo: 1,
          guestName: 'Frequent Visitor',
          period: [new Date(2015, 0, 2), new Date(2015, 0, 5)],
        }),
      ).to.eventually.be.rejectedWith(ExclusionConstraintError);
    });
  });
}
