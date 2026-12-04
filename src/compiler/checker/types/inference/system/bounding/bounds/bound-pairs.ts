/**
 * How the bound store (./index.ts) reads two of a variable's bounds against each other: which
 * lower bounds the others are checked against, which bounds a new one is checked against by its
 * strength, the role relating a pair bounds what they mention with, and the occurs check.
 */

import { openKeysIn } from '../../../../parts/type-parts.ts';
import type { OpenKey, Type } from '../../../../type/index.ts';
import {
  atLeast,
  type Bound,
  type BoundRole,
  type BoundSource,
  type LowerBound,
  strengthOf,
  strengths,
  type VariableBounds,
} from '../../../variable-bounds.ts';

/**
 * The lower bounds of `lower` its variable's other bounds are checked against: all but items apart.
 */
export function joining(lower: readonly LowerBound[]): readonly LowerBound[] {
  return lower.filter(({ isApart }) => isApart !== true);
}

/**
 * The role relating a variable's bounds `below` and `above` bounds what they mention with: advice
 * where either is; made by the construct whose match made `above`, so what `below` mentions is
 * bounded as that construct's consumer would bound it, and what `above` mentions, its own, as what
 * it is given.
 */
export function relatingOf(below: Bound, above: Bound): BoundRole {
  return { source: weakerOf(below, above), by: above.by };
}

/**
 * The bounds `bound` is checked against: every bound for advice, which yields where it disagrees;
 * the requirements alone for a requirement, which advice never refuses.
 */
export function checkedAgainst(bounds: VariableBounds, bound: Bound): VariableBounds {
  return atLeast(bounds, strengthOf(bound));
}

/** What gave two bounds a relation of them stands on: advice where either is (`relatingOf`). */
export function weakerOf(first: BoundRole, second: BoundRole): BoundSource {
  const isWeaker = strengths.indexOf(strengthOf(second)) < strengths.indexOf(strengthOf(first));
  return isWeaker ? second.source : first.source;
}

/** Whether `type` holds `parameter` inside it, being more than `parameter` alone. */
export function holdsItself(parameter: OpenKey, type: Type): boolean {
  const alone = type.kind === 'variable' || type.kind === 'parameter';
  return !alone && openKeysIn(type).includes(parameter);
}
