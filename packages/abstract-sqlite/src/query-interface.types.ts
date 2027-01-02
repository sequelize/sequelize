import type { ColumnDescription, GeneratedColumnOptions } from '@sequelize/core';

// SQLite needs to validate unqiue columns and foreign keys due to limitations in its ALTER TABLE implementation.
export interface SqliteColumnDescription extends ColumnDescription {
  unique?: boolean;
  generatedAs?: GeneratedColumnOptions;
  references?: {
    table: string;
    key: string;
  };
}

export type SqliteColumnsDescription = Record<string, SqliteColumnDescription>;
