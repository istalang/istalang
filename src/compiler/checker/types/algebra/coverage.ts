/**
 * Which values a bounded intersection can establish for a type test (proposal 21, Rule 9; its one judge,
 * constructs/patterns/walk/covers.ts): none; the members of their meet that reduce, `whole` where
 * that is every value of `type`; `undecided`, with the meet, where only an instantiation tells,
 * every part of the meet staying unreduced (a type parameter's, `T & String`); or `budget` where a question it asks
 * runs past its budget (Rule 2). Undecided never rules a pattern out. A member that doesn't reduce
 * beside one that does, the `T` of a `T | String` against `case String`, is left to the
 * instantiation, which collapses the union (§4.2).
 */

import { budgetAnswer, mustHold } from '../type/answers.ts';
import { membersOf, type Type } from '../type/index.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { meetOf, unionOf } from './index.ts';
import { isBelow, isEmpty } from './questions.ts';

/** Judges the empty, whole and partially decided parts of one type test under the pattern budget. */
export function coverJudged(type: Type, covered: Type, rules: AlgebraRules): CoverJudged {
  const met = meetOf(type, covered, rules);
  const empty = isEmpty(met, rules);
  if (mustHold(empty, 'fails')) {
    return { kind: 'none' };
  }
  const whole = isBelow(type, covered, rules);
  // Read as it is: past its budget is reported (5381), neither a yes nor a no.
  if (empty === budgetAnswer || whole === budgetAnswer) {
    return { kind: 'budget' };
  }
  const reduced = membersOf(met).filter((member) => member.kind !== 'meet');
  return reduced.length > 0
    ? { kind: 'met', type: unionOf(reduced, rules), whole: mustHold(whole, 'fails') }
    : { kind: 'undecided', type: met };
}

/** What `coverJudged` says a pattern matches of a value. */
export type CoverJudged =
  | { readonly kind: 'none' }
  | { readonly kind: 'met'; readonly type: Type; readonly whole: boolean }
  | { readonly kind: 'undecided'; readonly type: Type }
  | { readonly kind: 'budget' };
