/**
 * How a pair of the reach state is related other than plainly (index.ts): through `clone`s alone
 * (proposal 25B, rule 2), with the values those `clone`s gave; through the cells of captured
 * variables, which a closure holding one holds as those variables' storage, never as a second
 * holder of what they hold (../../captures.ts); or by types alone, as code nobody sees may come to
 * relate what it reaches (../../unseen/index.ts `closeOver`), which only handles' state can come to
 * hold, so no value holds by that as itself. Kept apart, each read by its own question.
 *
 * - **A trace is the set of its sources,** the shape the relation keeps it in (traced-row.ts: one
 *   set of bits per source), so joining traces is a union and nothing converts one into another.
 *   Rejected: a record of the three kinds beside it, which every read out of a relation built and
 *   every write took apart again.
 * - **One object per source,** so a source is a key by identity, of a set here and of a map there.
 */

import { memo } from '../../../../../../../foundation/structures/memo/index.ts';
import type { NodeId } from '../node-numbering.ts';

/** One thing a trace is through: a value a `clone` gave, a captured variable's cell, or types alone. */
export type TraceSource =
  | { readonly kind: 'clone' | 'cell'; readonly node: NodeId }
  | { readonly kind: 'types' };

/** What a pair related other than plainly is related through (the banner). */
export type Trace = ReadonlySet<TraceSource>;

/** How a pair is related: through what a `Trace` says, or plainly (undefined). */
export type Via = Trace | undefined;

const cloneSources = new Map<NodeId, TraceSource>();
const cellSources = new Map<NodeId, TraceSource>();
const typesSource: TraceSource = { kind: 'types' };

/** Related through the value `clone` a `clone` gave. */
export function throughClone(clone: NodeId): Trace {
  return new Set([memo(cloneSources, clone, () => ({ kind: 'clone', node: clone }))]);
}

/** Related through the cell `cell` of a captured variable. */
export function throughCell(cell: NodeId): Trace {
  return new Set([memo(cellSources, cell, () => ({ kind: 'cell', node: cell }))]);
}

/** Related by types alone (the banner). */
export const byTypes: Trace = new Set([typesSource]);

/** A trace through nothing: the pair is not related that way at all, nor plainly. */
export const unrelated: Trace = new Set();

/**
 * A pair derived from pairs related as `premises` say: plain where every premise is, else through
 * everything any of them is through.
 */
export function through(...premises: readonly Via[]): Via {
  const traced = premises.filter((premise) => premise !== undefined);
  return traced.length === 0 ? undefined : new Set(traced.flatMap((trace) => [...trace]));
}

/** The values the `clone`s `trace` is through gave. */
export function clonesOn(trace: Trace): ReadonlySet<NodeId> {
  return new Set([...trace].flatMap((source) => (source.kind === 'clone' ? [source.node] : [])));
}

/** The cells of captured variables `trace` is through. */
export function cellsOn(trace: Trace): readonly NodeId[] {
  return [...trace].flatMap((source) => (source.kind === 'cell' ? [source.node] : []));
}

/** Whether `trace` is through a relation by types alone (the banner). */
export function isByTypes(trace: Trace): boolean {
  return trace.has(typesSource);
}
