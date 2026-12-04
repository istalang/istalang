/**
 * Inference falling back to a bound (proposal 22, Rule 4): a parameter settled on an open type
 * that fails one of its conditions settles instead on the first type that open type is below by
 * its bounds' relations which the parameter takes, so `max(xs)` over `xs: Array<T>`, `T: Int`,
 * settles `max`'s `X: Comparable` on `Int`. It reads relations only, never "`within U` implies
 * `extends C`", which is false for a trait taking `Self`.
 */

import { openTypeBoundOf } from '../../conditions/reading/open-bounds.ts';
import type { Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';

/**
 * `settled`, or where `takes` refuses it, an open type, the first of the types it is below by its
 * bounds that `takes` admits; `settled` where none is, for the conditions to report.
 */
export function boundFallback(
  settled: Type,
  takes: (type: Type) => boolean,
  rules: Pick<TypeRules, 'openBoundOf'>,
): Type {
  // Only an open type has a bound to fall back to: a known one is settled as it is, unasked.
  const first = openTypeBoundOf(settled, rules);
  if (first === undefined || takes(settled)) {
    return settled;
  }
  // Bounds may name each other (`T: U, U: T`): the walk stops where it comes back.
  const seen = new Set<Type>([settled]);
  for (
    let bound: Type | undefined = first;
    bound !== undefined && !seen.has(bound);
    bound = openTypeBoundOf(bound, rules)
  ) {
    if (takes(bound)) {
      return bound;
    }
    seen.add(bound);
  }
  return settled;
}
