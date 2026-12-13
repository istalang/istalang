/**
 * How a pair of the reach state is related through `clone`s alone (index.ts, proposal 25B, rule 2):
 * the values those `clone`s gave, or none where it is related plainly.
 */

import type { NodeId } from '../node-numbering.ts';

/** The values the `clone`s alone a pair is related through gave; undefined where it is plain. */
export type Via = ReadonlySet<NodeId> | undefined;

/**
 * A pair derived from pairs related as `premises` say: plain where every premise is, else through
 * every `clone` any of them is through.
 */
export function through(...premises: readonly Via[]): Via {
  const cloned = premises.filter((premise) => premise !== undefined);
  return cloned.length === 0 ? undefined : new Set(cloned.flatMap((premise) => [...premise]));
}
