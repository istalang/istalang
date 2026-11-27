/**
 * What the algebra reads of a program: declarations only through the seam (../type/type-rules.ts),
 * each function taking the part of it it reads; these are the members a question
 * (emptiness/emptiness.ts) reads.
 */

import type { TypeRules } from '../type/type-rules.ts';

/** The rules of a program the algebra's questions and constructors read. */
export type AlgebraRules = Pick<
  TypeRules,
  | 'meets'
  | 'varianceOf'
  | 'awaitedOf'
  | 'memberUnionOf'
  | 'qualifierOf'
  | 'partsOf'
  | 'constraintsOf'
  | 'boundOf'
  | 'traitImplies'
>;
