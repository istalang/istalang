/**
 * Written type tests and value patterns share one intersection judgment (proposal 21, Rule 9).
 * An empty intersection excludes the subject. A reduced member describes values selected now,
 * with `whole` when the subject is included in the tested type.
 * A meet such as `T & String` may remain undecided until instantiation. It can still match.
 * When only some members reduce, the judgment returns those members. The remaining ones
 * can collapse after substitution (§4.2). Exceeding either query budget has its own result
 * so the caller can report it separately from a test deferred until instantiation (Rule 2).
 */

import { budgetAnswer, mustHold } from '../../type/answers.ts';
import { membersOf, type Type } from '../../type/index.ts';
import type { AlgebraRules } from '../algebra-rules.ts';
import { meetOf, unionOf } from '../index.ts';
import { isBelow, isEmpty } from '../questions.ts';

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
