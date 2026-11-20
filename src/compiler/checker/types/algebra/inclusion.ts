/**
 * Keeping the extremes of a list of types by inclusion (proposal 21, Rule 4): a union keeps the
 * members no other holds, a meet the parts held by no other, the first of two equivalent ones kept,
 * so a normal form doesn't depend on which of two equivalent spellings came first.
 */

import type { Type } from '../type/index.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { isBelow } from './questions.ts';

/** `members` but each below another kept one, the first of equivalent ones kept. */
export function mergedByInclusion(members: readonly Type[], rules: AlgebraRules): readonly Type[] {
  return withoutWithin(members, (member, other) => isBelow(member, other, rules).kind === 'yes');
}

/**
 * `types` but each `within` another one kept, the first of two within each other kept: an order
 * being transitive, what a dropped one was within holds it too.
 */
export function withoutWithin(
  types: readonly Type[],
  within: (inner: Type, outer: Type) => boolean,
): readonly Type[] {
  return types.filter(
    (type, index) =>
      !types.some(
        (other, at) => at !== index && within(type, other) && (at < index || !within(other, type)),
      ),
  );
}
