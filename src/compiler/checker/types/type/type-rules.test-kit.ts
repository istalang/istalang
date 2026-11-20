/**
 * Rules of no program, for unit tests of types/ built without a checker: no `any` member takes
 * another, no type has an associated type, a field or keys a computed type could reduce to, and
 * no type parameter stands for a member, qualifies functions or varies.
 */

import { errorType } from './primitives.ts';
import type { TypeRules } from './type-rules.ts';

/** TypeRules of a program declaring nothing. */
export const noProgramRules: TypeRules = {
  absorbs: () => false,
  associatedType: () => errorType,
  fieldType: () => errorType,
  keysOf: () => errorType,
  mappedType: () => errorType,
  matchType: () => errorType,
  isKeyOf: () => false,
  memberUnionOf: () => undefined,
  qualifierOf: () => undefined,
  varianceOf: () => [],
};
