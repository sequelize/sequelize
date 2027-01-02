import type { TableNameWithSchema } from '../abstract-dialect/query-interface.js';
import { BelongsToManyAssociation } from '../associations/belongs-to-many.js';
import { BelongsToAssociation } from '../associations/belongs-to.js';
import { HasManyAssociation } from '../associations/has-many.js';
import { HasOneAssociation } from '../associations/has-one.js';
import { BaseSqlExpression } from '../expression-builders/base-sql-expression.js';
import type { ModelStatic, NormalizedAttributeOptions } from '../model.js';

/**
 * A table read by generated attributes that use `dependsOn`: when its rows change, the rows of the model
 * whose `key` column matches one of the keys selected by `selectKeys` must be recomputed.
 */
export interface GeneratedColumnDependency {
  table: TableNameWithSchema;
  /** A column of the model's table */
  key: string;
  /** The primary key columns of `table`, which pair the old and new versions of updated rows */
  primaryKeys: string[];
  /** The column of `table` that holds the values of `key`, when `selectKeys` reads them from the changed rows alone */
  keyColumn?: string;
  /**
   * Returns the SQL that selects the values of `key` of the rows to recompute.
   *
   * @param changedRows the relation that holds the changed rows of `table`
   */
  selectKeys(changedRows: string): string;
  /**
   * Set if a row of the model points to rows of `table` itself: the condition that selects the ones of `NEW`.
   * They are locked while the row is computed, see {@link lockAssociatedRows}.
   */
  ownRowCondition?: string;
  /**
   * Set if the rows of `table` point to rows of another table that the expression reads, as those of a through table do.
   * Returns the SQL that locks the ones of the changed rows.
   *
   * @param changedRows the relation that holds the changed rows of `table`
   */
  lockAssociatedRows?(changedRows: string): string;
}

/**
 * Returns the associations an attribute's `generatedAs` option depends on, if any.
 *
 * @param attribute
 */
export function getGeneratedAttributeDependsOn(
  attribute: Pick<NormalizedAttributeOptions, 'generatedAs'>,
): readonly string[] | undefined {
  const { generatedAs } = attribute;
  if (generatedAs == null || generatedAs instanceof BaseSqlExpression) {
    return undefined;
  }

  return generatedAs.dependsOn;
}

/**
 * Lists the tables read by the generated attributes of a model that use `dependsOn`,
 * resolved from the model's associations.
 *
 * @param model
 * @param attributes the attributes to list the tables of, all of them by default
 */
export function getGeneratedColumnDependencies(
  model: ModelStatic,
  attributes: Iterable<NormalizedAttributeOptions> = model.modelDefinition.attributes.values(),
): GeneratedColumnDependency[] {
  const { queryGenerator } = model.sequelize;
  const q = (identifier: string) => queryGenerator.quoteIdentifier(identifier);
  const dependencies = new Map<string, GeneratedColumnDependency>();
  const primaryKeys = ({ modelDefinition }: ModelStatic) =>
    [...modelDefinition.primaryKeysAttributeNames].map(attributeName =>
      modelDefinition.getColumnName(attributeName),
    );

  function add(dependency: GeneratedColumnDependency) {
    // two associations to one table differ by the key of the model they match
    dependencies.set(
      `${queryGenerator.quoteTable(dependency.table)} ${dependency.key} ${dependency.selectKeys('')}`,
      dependency,
    );
  }

  for (const attribute of attributes) {
    for (const associationName of getGeneratedAttributeDependsOn(attribute) ?? []) {
      const association = model.associations[associationName];
      if (!association) {
        throw new Error(
          `Generated attribute "${model.name}.${attribute.attributeName}" depends on association "${associationName}", which ${model.name} does not have.`,
        );
      }

      if (association instanceof BelongsToManyAssociation) {
        const throughTable = association.throughModel.table;
        const sourceKey = q(association.identifierField);

        add({
          table: throughTable,
          key: association.sourceKeyField,
          primaryKeys: primaryKeys(association.throughModel),
          keyColumn: association.identifierField,
          selectKeys: rows => `SELECT ${sourceKey} FROM ${rows}`,
          lockAssociatedRows: rows =>
            `PERFORM FROM ${queryGenerator.quoteTable(association.target.table)} AS target WHERE target.${q(association.targetKeyField)} = ANY(ARRAY(SELECT changed.${q(association.foreignIdentifierField)} FROM ${rows} AS changed)) ORDER BY target.${q(association.targetKeyField)} FOR SHARE;`,
        });
        add({
          table: association.target.table,
          key: association.sourceKeyField,
          primaryKeys: primaryKeys(association.target),
          selectKeys: rows =>
            `SELECT through.${sourceKey} FROM ${queryGenerator.quoteTable(throughTable)} AS through INNER JOIN ${rows} AS target ON through.${q(association.foreignIdentifierField)} = target.${q(association.targetKeyField)}`,
        });
      } else if (
        association instanceof HasManyAssociation ||
        association instanceof HasOneAssociation
      ) {
        add({
          table: association.target.table,
          key: association.sourceKeyField,
          primaryKeys: primaryKeys(association.target),
          keyColumn: association.identifierField,
          selectKeys: rows => `SELECT ${q(association.identifierField)} FROM ${rows}`,
        });
      } else if (association instanceof BelongsToAssociation) {
        add({
          table: association.target.table,
          key: association.identifierField,
          primaryKeys: primaryKeys(association.target),
          keyColumn: association.targetKeyField,
          selectKeys: rows => `SELECT ${q(association.targetKeyField)} FROM ${rows}`,
          ownRowCondition: `${q(association.targetKeyField)} = NEW.${q(association.identifierField)}`,
        });
      }
    }
  }

  return [...dependencies.values()];
}
