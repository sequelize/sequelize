import type {
  ColumnDescription,
  DescribeTableOptions,
  QueryRawOptions,
  TableOrModel,
} from '@sequelize/core';
import type { PostgresDialect } from './dialect.js';
import { PostgresQueryInterfaceTypescript } from './query-interface-typescript.internal.js';

export interface PostgresColumnDescription extends ColumnDescription {
  /** The values of the enum, or an empty array if the column is not an enum */
  special: string[];
}

export type PostgresColumnsDescription = Record<string, PostgresColumnDescription>;

export interface PostgresEnumDescription {
  enum_name: string;
  enum_value: string[];
}

export class PostgresQueryInterface<
  Dialect extends PostgresDialect = PostgresDialect,
> extends PostgresQueryInterfaceTypescript<Dialect> {
  describeTable(
    tableName: TableOrModel,
    options?: DescribeTableOptions,
  ): Promise<PostgresColumnsDescription>;

  /**
   * Drops an enum type. It must not be used by a column anymore.
   *
   * @param enumName The name of the enum type
   * @param options Query options
   */
  dropEnum(enumName: string, options?: QueryRawOptions): Promise<void>;

  /**
   * Lists the enum types of a schema.
   *
   * @param tableName A table in the schema. All enum types of that schema are listed, not only those of the table. Defaults to the default schema.
   * @param options Query options
   */
  pgListEnums(
    tableName?: TableOrModel | null,
    options?: QueryRawOptions,
  ): Promise<PostgresEnumDescription[]>;
}
