/**
 * What one node relates to in a traced relation (traced-relation.ts), as bits by the analysis's
 * numbering: everything, what of it plainly, and what of it each source of a trace (via.ts) is on.
 *
 * - **A write relates whole rows.** The analysis's relations run dense and most of what a write adds
 *   holds already, so a write takes a word per row where taking its pairs one by one cost it a
 *   lookup, and a trace made, for each.
 * - **One set of bits per source,** a pair's trace being every source it is on: joining traces is
 *   then the union of bits too. Sources on a pair that is plain say nothing, here as in the
 *   relation: a pair plain once may keep what it was through before.
 * - **A row is a view:** its bits may be a relation's own, so nothing here changes them.
 */

import { TypedFastBitSet } from 'typedfastbitset';
import { joinBits } from '../../../../../../../foundation/structures/collections/bits.ts';
import { memo } from '../../../../../../../foundation/structures/memo/index.ts';
import type { NodeId } from '../node-numbering.ts';
import { type Trace, unrelated, type Via } from './via.ts';

/** One thing a trace is through: a value a `clone` gave, a captured variable's cell, or types alone. */
export type TraceSource =
  | { readonly kind: 'clone' | 'cell'; readonly node: NodeId }
  | { readonly kind: 'types' };

export interface TracedRow {
  readonly all: TypedFastBitSet;
  readonly plain: TypedFastBitSet;
  readonly through: ReadonlyMap<TraceSource, TypedFastBitSet>;
}

// A source is a key by identity, so there is one object of each.
const cloneSources = new Map<NodeId, TraceSource>();
const cellSources = new Map<NodeId, TraceSource>();
const typesSource: TraceSource = { kind: 'types' };

function sourceIn(
  sources: Map<NodeId, TraceSource>,
  kind: 'clone' | 'cell',
  node: NodeId,
): TraceSource {
  return memo(sources, node, () => ({ kind, node }));
}

/** The sources of the trace `via`; none where plain. */
export function sourcesOf(via: Via): readonly TraceSource[] {
  if (via === undefined) {
    return [];
  }
  const { clones, cells, byTypes } = via;
  return [
    ...[...clones].map((node) => sourceIn(cloneSources, 'clone', node)),
    ...[...cells].map((node) => sourceIn(cellSources, 'cell', node)),
    ...(byTypes ? [typesSource] : []),
  ];
}

/** The trace through `sources`. */
export function traceOf(sources: readonly TraceSource[]): Trace {
  if (sources.length === 0) {
    return unrelated;
  }
  const nodes = (kind: 'clone' | 'cell') =>
    new Set(sources.flatMap((source) => (source.kind === kind ? [source.node] : [])));
  return { clones: nodes('clone'), cells: nodes('cell'), byTypes: sources.includes(typesSource) };
}

/** The row relating to `bits` through `via`. */
export function rowOf(bits: TypedFastBitSet, via: Via): TracedRow {
  return rowThrough({ all: bits, plain: bits, through: new Map() }, via);
}

/** `row`, everything in it through `via` too. */
export function rowThrough(row: TracedRow, via: Via): TracedRow {
  if (via === undefined) {
    return row;
  }
  // No pair is plain any more, so what a plain one kept unread must not speak for it.
  const through = new Map(
    [...row.through].map(([source, on]) => [source, on.new_difference(row.plain)] as const),
  );
  for (const source of sourcesOf(via)) {
    through.set(source, row.all);
  }
  return { all: row.all, plain: new TypedFastBitSet(), through };
}

/** What of `row` is in `bits`. */
export function rowWithin(row: TracedRow, bits: TypedFastBitSet): TracedRow {
  const through = new Map<TraceSource, TypedFastBitSet>();
  for (const [source, on] of row.through) {
    if (on.intersects(bits)) {
      through.set(source, on.new_intersection(bits));
    }
  }
  return {
    all: row.all.new_intersection(bits),
    plain: row.plain.new_intersection(bits),
    through,
  };
}

/** What `first` or `second` relates to: plainly where either does, else through what both say. */
export function eitherRow(first: TracedRow, second: TracedRow): TracedRow {
  const through = new Map(first.through);
  for (const [source, on] of second.through) {
    const known = through.get(source);
    through.set(source, known === undefined ? on : bothBits(known, on));
  }
  return {
    all: bothBits(first.all, second.all),
    plain: bothBits(first.plain, second.plain),
    through,
  };
}

function bothBits(first: TypedFastBitSet, second: TypedFastBitSet): TypedFastBitSet {
  const both = first.clone();
  joinBits(both, second);
  return both;
}
