import type {
  GeoJson,
  GeoJsonLineString,
  GeoJsonPoint,
  GeoJsonPolygon,
  InferAttributes,
  InferCreationAttributes,
} from '@sequelize/core';
import { DataTypes, GeoJsonType, Model, sql } from '@sequelize/core';
import { sequelize } from '../_setup.js';

export const dataTypes = [
  DataTypes.STRING(255), // #line string
  DataTypes.CHAR(1000), // #line char
  DataTypes.TEXT('tiny'), // TINYTEXT #line text
  DataTypes.CITEXT, // #line citext
  DataTypes.TINYINT, // #line tinyint
  DataTypes.SMALLINT, // #line smallint
  DataTypes.MEDIUMINT, // #line mediumint
  DataTypes.INTEGER, // #line integer
  DataTypes.BIGINT, // #line bigint
  DataTypes.FLOAT, // #line float
  DataTypes.DOUBLE, // #line double
  DataTypes.DECIMAL, // #line decimal
  DataTypes.BOOLEAN, // #line boolean
  DataTypes.TIME(3), // #line time
  DataTypes.DATE(3), // #line date
  DataTypes.DATEONLY, // #line dateonly
  DataTypes.HSTORE, // #line hstore
  DataTypes.JSON, // #line json
  DataTypes.JSONB, // #line jsonb
  DataTypes.ARRAY(DataTypes.DECIMAL), // #line array
  DataTypes.CIDR, // #line cidr
  DataTypes.INET, // #line inet
  DataTypes.MACADDR, // #line macaddr
  DataTypes.MACADDR8, // #line macaddr8
  DataTypes.TSVECTOR, // #line tsvector
];

export function now() {
  // #region now
  const User = sequelize.define('User', {
    registeredAt: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },
  });
  // #endregion now
}

export function blob() {
  // #region blob
  const User = sequelize.define('User', {
    profilePicture: {
      type: DataTypes.BLOB,
    },
  });
  // #endregion blob
}

export function range() {
  // #region range
  // A range of integers
  DataTypes.RANGE(DataTypes.INTEGER);
  // A range of bigints
  DataTypes.RANGE(DataTypes.BIGINT);
  // A range of decimals
  DataTypes.RANGE(DataTypes.DECIMAL);
  // A range of timestamps
  DataTypes.RANGE(DataTypes.DATE);
  // A range of dates
  DataTypes.RANGE(DataTypes.DATEONLY);
  // #endregion range
}

export function uuid() {
  // #region uuid
  const User = sequelize.define('User', {
    id: {
      type: DataTypes.UUID.V4,
      defaultValue: sql.uuidV4,
    },
  });
  // #endregion uuid
}

export function virtual(hash: (value: string) => string) {
  // #region virtual
  sequelize.define('User', {
    passwordHash: DataTypes.STRING,
    password: {
      type: DataTypes.VIRTUAL,
      set(value: string) {
        // Remember to set the data value, otherwise it won't be validated
        this.setDataValue('password', value);
        this.setDataValue('passwordHash', hash(value));
      },
      validate: {
        isLongEnough(value: string) {
          if (value.length < 7) {
            throw new Error('Please choose a longer password');
          }
        },
      },
    },
  });
  // #endregion virtual

  // #region virtual-dependencies
  sequelize.define('User', {
    active: {
      type: new DataTypes.VIRTUAL(DataTypes.BOOLEAN, ['createdAt']),
      get() {
        const createdAt = this.get('createdAt') as Date | undefined;

        return (
          createdAt !== undefined && createdAt.getTime() > Date.now() - 7 * 24 * 60 * 60 * 1000
        );
      },
    },
  });
  // #endregion virtual-dependencies
}

export function enumeration() {
  // #region enum
  DataTypes.ENUM('value', 'another value');
  DataTypes.ENUM(['value', 'another value']);
  DataTypes.ENUM({
    values: ['value', 'another value'],
  });
  // #endregion enum
}

class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare username: string;
  declare geometry: GeoJson;
}

export function geometry() {
  // #region geometry
  DataTypes.GEOMETRY;
  DataTypes.GEOMETRY(GeoJsonType.Point);
  DataTypes.GEOMETRY(GeoJsonType.Point, 4326);
  // #endregion geometry

  // #region geography
  DataTypes.GEOGRAPHY;
  DataTypes.GEOGRAPHY(GeoJsonType.Point);
  DataTypes.GEOGRAPHY(GeoJsonType.Point, 4326);
  // #endregion geography
}

export async function point() {
  // #region geometry-point
  const point: GeoJsonPoint = { type: 'Point', coordinates: [-76.9847, 39.8072] }; // GeoJson format: [lng, lat]

  await User.create({ username: 'username', geometry: point });
  // #endregion geometry-point
}

export async function lineString() {
  // #region geometry-line-string
  const line: GeoJsonLineString = {
    type: 'LineString',
    coordinates: [
      [100, 0],
      [101, 1],
    ],
  };

  await User.create({ username: 'username', geometry: line });
  // #endregion geometry-line-string
}

export async function polygon() {
  // #region geometry-polygon
  const polygon: GeoJsonPolygon = {
    type: 'Polygon',
    coordinates: [
      [
        [100, 0],
        [101, 0],
        [101, 1],
        [100, 1],
        [100, 0],
      ],
    ],
  };

  await User.create({ username: 'username', geometry: polygon });
  // #endregion geometry-polygon
}

export async function pointWithSrid() {
  // #region geometry-srid
  const point: GeoJsonPoint = {
    type: 'Point',
    coordinates: [-76.9847, 39.8072], // GeoJson format: [lng, lat]
    crs: { type: 'name', properties: { name: 'EPSG:4326' } },
  };

  await User.create({ username: 'username', geometry: point });
  // #endregion geometry-srid
}
