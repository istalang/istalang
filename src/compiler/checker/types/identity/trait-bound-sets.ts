/**
 * Sets of trait bounds a condition or an `any` type holds, where a trait another extends is held
 * `through` it (§8.2): one copy of each by meaning, the `through` one kept so the set prints alike in
 * any order, and the bounds it writes.
 */

import type { TraitBound } from '../type/index.ts';
import { sameTraitBound } from './identity.ts';

/**
 * `bounds`, each trait bound once by meaning, in the order first written: the copy another trait
 * brings in (`through`) kept where there is one, so a set holding a trait and one extending it
 * prints the extending one alone whatever its order (`writtenTraitBounds`).
 */
export function distinctTraitBounds(bounds: readonly TraitBound[]): readonly TraitBound[] {
  const kept: TraitBound[] = [];
  for (const bound of bounds) {
    const index = kept.findIndex((each) => sameTraitBound(each, bound));
    if (index === -1) {
      kept.push(bound);
    } else if (bound.through !== undefined) {
      kept[index] = bound;
    }
  }
  return kept;
}

/** The trait bounds of a set as written: those no other bound of it extends (`through`). */
export function writtenTraitBounds(bounds: readonly TraitBound[]): readonly TraitBound[] {
  return bounds.filter((bound) => bound.through === undefined);
}
