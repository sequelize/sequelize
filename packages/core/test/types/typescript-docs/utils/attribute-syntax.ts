import { parseAttributeSyntax } from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/attribute-syntax.js';

export function parse() {
  // #region parse-attribute-syntax
  parseAttributeSyntax('id'); // => attribute('id')
  parseAttributeSyntax('$user.id$'); // => association(['user'], 'id')
  parseAttributeSyntax('json.key'); // => jsonPath(attribute('json'), ['key'])
  parseAttributeSyntax('name::number'); // => cast(attribute('name'), 'number')
  parseAttributeSyntax('json.key::number'); // => cast(jsonPath(attribute('json'), ['key']), 'number')
  // #endregion parse-attribute-syntax
}
