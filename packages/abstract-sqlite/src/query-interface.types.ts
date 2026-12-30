import type { ColumnDescription } from '@sequelize/core';

// SQLite needs to validate unqiue columns and foreign keys due to limitations in its ALTER TABLE implementation.
export interface SqliteColumnDescription extends ColumnDescription {
  unique?: boolean;
  references?: {
    table: string;
    key: string;
  };
  onUpdate?: string;
  onDelete?: string;
}

export type SqliteColumnsDescription = Record<string, SqliteColumnDescription>;

export interface SqliteForeignKey {
  seq: number;
  table: string;
  from: string;
  to: string | null;
  on_update: string;
  on_delete: string;
}
