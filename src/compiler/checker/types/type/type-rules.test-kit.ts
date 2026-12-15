/**
 * Rules of no program, for unit tests of types/ built without a checker: no `any` member takes
 * another, no type has an associated type, a field or keys a computed type could reduce to, and
 * no type parameter stands for a member, qualifies functions or varies. No type meets a trait or a condition, so
 * no value is one of an `any` type; no nominal value is built of anything the algebra looks into;
 * and no trait implies another.
 */

import { unconstrained } from '../conditions/condition/index.ts';
import { noAnswer } from './answers.ts';
import { errorType } from './primitives.ts';
import type { TypeRules } from './type-rules.ts';

/** TypeRules of a program declaring nothing. */
export const noProgramRules: TypeRules = {
  associatedType: () => undefined,
  fieldType: () => undefined,
  keysOf: () => undefined,
  mappedType: () => errorType,
  matchType: () => errorType,
  isKeyOf: () => false,
  wellKnownBareType: () => errorType,
  varianceOf: () => [],
  awaitedOf: () => undefined,
  meets: () => noAnswer,
  meetsCondition: () => noAnswer,
  partsOf: () => ({ kind: 'opaque' }),
  knownBoundsOf: () => unconstrained,
  openBoundOf: (type, read) => read(noProgramRules.knownBoundsOf(type)),
  knownOf: () => unconstrained,
  traitImplies: () => noAnswer,
};
