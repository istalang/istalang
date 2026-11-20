/**
 * Keeping the extremes of a list of types by inclusion (proposal 21, Rule 4): a union keeps the
 * members no other holds, a meet the parts held by no other. Of two equivalent ones the first in
 * the algebra's listing order is kept (keys.ts `byKey`), never the first written, so a normal form,
 * and its key, don't depend on the order its parts came in (note 3).
 */

import type { Type } from '../type/index.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { byKey } from './keys.ts';
import { isBelow } from './questions.ts';

/** `members` but each below another kept one (the banner). */
export function mergedByInclusion(members: readonly Type[], rules: AlgebraRules): readonly Type[] {
  return withoutWithin(members, (member, other) => isBelow(member, other, rules).kind === 'yes');
}

/**
 * `types` but each `within` another one kept, of two within each other the first listed kept: an
 * order being transitive, what a dropped one was within holds it too.
 */
export function withoutWithin(
  types: readonly Type[],
  within: (inner: Type, outer: Type) => boolean,
): readonly Type[] {
  return types.filter(
    (type, index) =>
      !types.some(
        (other, at) =>
          at !== index && within(type, other) && (byKey(other, type) < 0 || !within(other, type)),
      ),
  );
}
