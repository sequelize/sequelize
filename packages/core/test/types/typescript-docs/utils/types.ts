import type {
  MakeNullishOptional,
  NullishPropertiesOf,
} from '@sequelize/core/_non-semver-use-at-your-own-risk_/utils/types.js';
import { expectTypeOf } from 'expect-type';

// #region nullish-properties-of
type NullishProps = NullishPropertiesOf<{
  id: number | undefined;
  createdAt: string | undefined;
  firstName: string | null; // nullable properties are included
  lastName?: string; // optional properties are included
}>;

// is equal to

type ExpectedNullishProps = 'id' | 'createdAt' | 'firstName' | 'lastName';
// #endregion nullish-properties-of

// #region make-nullish-optional
type MyOptionalType = MakeNullishOptional<{
  id: number | undefined;
  firstName: string;
  lastName: string | null;
}>;

// is equal to

interface ExpectedOptionalType {
  // this property is optional.
  id?: number | undefined;
  firstName: string;
  // this property is optional.
  lastName?: string | null;
}
// #endregion make-nullish-optional

expectTypeOf<MyOptionalType>().toExtend<ExpectedOptionalType>();
expectTypeOf<ExpectedOptionalType>().toExtend<MyOptionalType>();
expectTypeOf<NullishProps>().toEqualTypeOf<ExpectedNullishProps>();
