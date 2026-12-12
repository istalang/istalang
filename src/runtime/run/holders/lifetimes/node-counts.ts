/**
 * The holders of a composite node, counted on the node itself (definition/values/builders.ts):
 * every heap value but a run object, which keeps its own count, and what lives behind a seam.
 *
 * - **Exact:** a node's count is how many holders it has: registers, cells, other nodes, a run's
 *   tables. A node just built is held by none; its builder's hold makes one.
 * - **Losing its last holder** releases what the node held, one holder fewer of each of its parts,
 *   so the counts of what it shared stay exact too.
 * - **Pinned** (`Infinity`): held for good by a holder that never lets go (a constant, the JSON a
 *   run wrote), so a hold or a let-go leaves it be, and it never changes in place.
 */

import { addHolders, holdersOf } from '../../../../definition/values/builders.ts';
import {
  type CompositeValue,
  childValues,
  type Value,
} from '../../../../definition/values/values.ts';

/** Whether `value` is a composite node, whose holders its count follows: asked of every let-go. */
export function isNode(value: Value | undefined): value is CompositeValue {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { kind } = value;
  return (
    kind === 'struct' ||
    kind === 'array' ||
    kind === 'variant' ||
    kind === 'tuple' ||
    kind === 'map' ||
    kind === 'closure'
  );
}

/** Whether `node` was just built: no holder holds it yet. */
export function isFresh(node: CompositeValue): boolean {
  return holdersOf(node) === 0;
}

/** Whether a write may change `node` in place: one holder at most, not counting `discounted`. */
export function hasOneHolder(node: CompositeValue, discounted = 0): boolean {
  return holdersOf(node) - discounted <= 1;
}

/** One holder more of `node`. */
export function heldOnce(node: CompositeValue): void {
  addHolders(node, 1);
}

/** Pins `node`: held for good. */
export function pinned(node: CompositeValue): void {
  addHolders(node, Number.POSITIVE_INFINITY);
}

/**
 * One holder fewer of `node`; its parts, which lose their holder in turn, when it had one left. A
 * node held by none lets go of nothing: a bare enum tag, which nothing counts, met as a part.
 */
export function releasedParts(node: CompositeValue): readonly Value[] {
  const left = addHolders(node, -1);
  if (left < 0) {
    addHolders(node, 1);
  }
  return left === 0 ? childValues(node) : [];
}

/** Counts `node`, just built, as held by the one holder it now has. */
export function heldFirst(node: CompositeValue): void {
  addHolders(node, 1);
}
