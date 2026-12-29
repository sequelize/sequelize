import type { Class } from 'type-fest';
import type { Model, ModelStatic } from '../model.js';
import type { Sequelize } from '../sequelize.js';
import type { Association } from './base.js';

export * from './base.js';
export * from './belongs-to-many.js';
export * from './belongs-to.js';
export * from './has-many.js';
export * from './has-one.js';

export interface BeforeAssociateEventData {
  source: ModelStatic<Model>;
  target: ModelStatic<Model>;
  sequelize: Sequelize;
  type: Class<Association>;
}

export interface AfterAssociateEventData extends BeforeAssociateEventData {
  association: Association;
}
