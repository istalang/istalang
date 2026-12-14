/**
 * How a pair of the reach state is related other than plainly (index.ts): through `clone`s alone
 * (proposal 25B, rule 2), with the values those `clone`s gave; through the cells of captured
 * variables, which a closure holding one holds as those variables' storage, never as a second
 * holder of what they hold (../../captures.ts); or by types alone, as code nobody sees may come to
 * relate what it reaches (../../unseen/index.ts `closeOver`), which only handles' state can come to
 * hold, so no value holds by that as itself. Kept apart, each read by its own question.
 */

import type { NodeId } from '../node-numbering.ts';

/** What a pair related other than plainly is related through (the banner). */
export interface Trace {
  /** The values the `clone`s it is related through gave. */
  readonly clones: ReadonlySet<NodeId>;
  /** The cells of captured variables it is related through. */
  readonly cells: ReadonlySet<NodeId>;
  /** Whether it is related through a relation by types alone (the banner). */
  readonly byTypes: boolean;
}

/** How a pair is related: through what a `Trace` says, or plainly (undefined). */
export type Via = Trace | undefined;

/** Related through the cell `cell` of a captured variable. */
export function throughCell(cell: NodeId): Trace {
  return { clones: new Set(), cells: new Set([cell]), byTypes: false };
}

/** Related by types alone (the banner). */
export const byTypes: Trace = { clones: new Set(), cells: new Set(), byTypes: true };

/**
 * A pair derived from pairs related as `premises` say: plain where every premise is, else through
 * everything any of them is through.
 */
export function through(...premises: readonly Via[]): Via {
  const traced = premises.filter((premise) => premise !== undefined);
  return traced.length === 0 ? undefined : traced.reduce(joined);
}

/** What one pair is through, by two ways of relating it, neither plain: either's. */
export function joined(first: Trace, second: Trace): Trace {
  return {
    clones: new Set([...first.clones, ...second.clones]),
    cells: new Set([...first.cells, ...second.cells]),
    byTypes: first.byTypes || second.byTypes,
  };
}

/** A trace through nothing: the pair is not related that way at all, nor plainly. */
export const unrelated: Trace = { clones: new Set(), cells: new Set(), byTypes: false };
