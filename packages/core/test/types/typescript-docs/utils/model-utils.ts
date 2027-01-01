import type { ModelStatic } from '@sequelize/core';
import { isSameInitialModel } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/model-utils.js';

export function sameInitialModel(User: ModelStatic) {
  // #region is-same-initial-model
  isSameInitialModel(User, User.withScope('myScope')); // true
  // #endregion is-same-initial-model
}
