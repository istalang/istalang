/**
 * Joining sets of small numbers kept as bits (typedfastbitset). The library widens a set to twice
 * the width of a wider one joined into it, so sets joined into each other in turn, as analyses
 * do along a path or round a loop, would double until none can be made; one a join widened is
 * trimmed back here, to what its highest bit needs.
 */

import type { TypedFastBitSet } from 'typedfastbitset';

/** Adds to `into` what `from` holds. */
export function joinBits(into: TypedFastBitSet, from: TypedFastBitSet): void {
  const widens = into.words.length < from.words.length;
  into.union(from);
  if (widens) {
    into.trim();
  }
}
