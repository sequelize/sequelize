import { DataTypes, Model } from '@sequelize/core';
import { Attribute, ModelValidator, ValidateAttribute } from '@sequelize/core/decorators-legacy';

export function validateAttribute() {
  // #region validate-attribute
  class User extends Model {
    @Attribute(DataTypes.STRING)
    @ValidateAttribute({
      myCustomValidator: () => {
        // this function will run when this attribute is validated.
      },
    })
    declare name: string;
  }
  // #endregion validate-attribute
}

export function modelValidator(VALID_NAME: string, ERROR_MESSAGE: string) {
  // #region model-validator
  class User extends Model {
    declare name: string;

    @ModelValidator
    onValidate() {
      if (this.name !== VALID_NAME) {
        throw new Error(ERROR_MESSAGE);
      }
    }

    @ModelValidator
    static onValidate(instance: User) {
      if (instance.name !== VALID_NAME) {
        throw new Error(ERROR_MESSAGE);
      }
    }
  }
  // #endregion model-validator
}
