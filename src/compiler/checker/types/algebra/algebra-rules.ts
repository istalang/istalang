/**
 * What the algebra reads of a program, and what one question of it is while it runs.
 *
 * - The algebra reads declarations only through the seam (../type/type-rules.ts), each function
 *   taking the part of it it reads; these are the members the questions read.
 * - A question carries its own coinductive guard and budget (emptiness/emptiness.ts), so what a
 *   part of it asks of the parts of a type (a tuple's items, a nominal type's arguments, a
 *   function's parameters) is asked under both, never as a question of its own.
 */

import type { Answer } from '../type/answers.ts';
import type { Type } from '../type/index.ts';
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

/** A question of emptiness while it runs, as the banner says. */
export interface Question {
  readonly rules: AlgebraRules;
  /**
   * Whether no value is a value of every type of `pos` and of no type of `neg`, for every
   * instantiation of the type parameters they hold; asked inside this question.
   */
  readonly nested: (pos: readonly Type[], neg: readonly Type[]) => Answer;
  /**
   * Whether this question is past its budget, so every part it asks now answers `budgetAnswer`:
   * a split asking many stops instead of asking each.
   */
  readonly spent: () => boolean;
}
