/**
 * How the bound store (./index.ts) reads two of a variable's bounds against each other: which
 * lower bounds the others are checked against, which bounds a new one is checked against by its
 * strength, the role relating a pair bounds what they mention with, and the occurs check.
 */

import { mentions } from '../../../../parts/type-parts.ts';
import { isBareOpen, type OpenKey, type Type } from '../../../../type/index.ts';
import {
  type Bound,
  type BoundRole,
  type BoundSource,
  strengthOf,
  strengths,
} from '../../../variable-bounds.ts';

/**
 * How relating two of a variable's bounds bounds what they mention: a role, and the use whose
 * bound being added relates them, if any, which the bounds it makes stand for, so one a body's
 * local refuses is that use's error (../binding.ts `notesRefused`).
 */
export type BoundsRelating = BoundRole & Pick<Bound, 'site'>;

/**
 * The role relating a variable's bounds `below` and `above` bounds what they mention with: advice
 * where either is; made by the construct whose match made `above`, so what `below` mentions is
 * bounded as that construct's consumer would bound it, and what `above` mentions, its own, as what
 * it is given; at the site of `made`, whichever of them is being added.
 */
export function relatingOf(below: Bound, above: Bound, made: Bound): BoundsRelating {
  return { source: weakerOf(below, above), by: above.by, site: made.site };
}

/** What gave two bounds a relation of them stands on: advice where either is (`relatingOf`). */
export function weakerOf(first: BoundRole, second: BoundRole): BoundSource {
  const isWeaker = strengths.indexOf(strengthOf(second)) < strengths.indexOf(strengthOf(first));
  return isWeaker ? second.source : first.source;
}

/** Whether `type` holds `parameter` inside it, being more than `parameter` alone. */
export function holdsItself(parameter: OpenKey, type: Type): boolean {
  return !isBareOpen(type) && mentions(type, parameter);
}

/**
 * Whether `type` is `parameter` itself, a bound that says nothing of it: what a variable fixed to
 * one standing for itself hands back once that one is solved as itself.
 */
export function isItself(parameter: OpenKey, type: Type): boolean {
  return isBareOpen(type) && mentions(type, parameter);
}
