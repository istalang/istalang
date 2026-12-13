/**
 * Where what a node holds came from by `clone` (proposal 25B, rule 2), as the `nodes` grain records
 * it (../../grains/clone-origins.ts), for the copy demands' clone partners (../../copy-openings.ts).
 *
 * - **Recorded** on what a `clone` gave, and on what came to hold it: a copy, a part or an item read
 *   out of it, a call's result its summary relates to it, a place it was written into, a part of a
 *   value made of it.
 * - **Read along what a node was read out of:** a part or an item of a clone's value is the
 *   clone's, unless read behind a handle, whose state no `clone` copies, or out of a capture. What
 *   holds only items a `clone` gave (an array made of them, a call's result holding them) has its
 *   record on its item path (`itemsOf`), which an item read of it reads first.
 * - **Partners** of an opened node (`clonedPartnersOf`): what what it holds came from by `clone`,
 *   and what came to hold a `clone` of the opener: of its own node, a value a `clone` gave; of an
 *   item of it, also what holds the items one gave.
 */

import type { ValueId } from '../../../../../surface/flow/flow-ir.ts';
import type { NodeId } from '../node-numbering.ts';
import type { Nodes } from '../nodes.ts';
import { readsBehindHandle } from '../paths.ts';
import type { FlowState } from './facts.ts';

/**
 * The holders a node's holdings were cloned from, each with the values the `clone`s between it and
 * the node gave: they share those nodes with nothing between them but those `clone`s.
 */
export type ClonedFrom = ReadonlyMap<NodeId, ReadonlySet<ValueId>>;

/** What `first` and `second` say a node's `clone`s came from, together. */
export function clonedFromBoth(first: ClonedFrom | undefined, second: ClonedFrom): ClonedFrom {
  const both = new Map(first);
  for (const [source, via] of second) {
    both.set(source, new Set([...(both.get(source) ?? []), ...via]));
  }
  return both;
}

/** Where what `node` holds came from by `clone`, read along what it was read out of (the banner). */
export function clonedFromOf(
  nodes: Nodes,
  state: Pick<FlowState, 'clones'>,
  node: NodeId,
): ClonedFrom | undefined {
  for (let at: NodeId | undefined = node; at !== undefined; ) {
    const read = nodes.pathOf(at);
    const items = read?.kind === 'through' ? itemsOf(nodes, read.root) : undefined;
    const found =
      state.clones.get(at) ?? (items === undefined ? undefined : state.clones.get(items));
    if (found !== undefined) {
      return found;
    }
    const outOf =
      read !== undefined &&
      read.kind !== 'saved' &&
      read.part.kind !== 'capture' &&
      !readsBehindHandle(nodes, read);
    at = outOf ? read.root : undefined;
  }
  return undefined;
}

/** The node standing for the items `node` holds behind it, where a record of them is kept. */
export function itemsOf(nodes: Nodes, node: NodeId): NodeId {
  return nodes.path(node, { kind: 'item' }, undefined);
}

/** A node sharing an opened node through `clone`s alone, with the values those `clone`s gave. */
interface ClonedPartner {
  readonly partner: NodeId;
  readonly via: ReadonlySet<ValueId>;
}

/** The partners of `node`, opened by the value `opener`, if a value, `own` its own (the banner). */
export function clonedPartnersOf(
  nodes: Nodes,
  state: Pick<FlowState, 'clones'>,
  {
    node,
    opener,
    own,
  }: { readonly node: NodeId; readonly opener: ValueId | undefined; readonly own: boolean },
): readonly ClonedPartner[] {
  const sources = [...(clonedFromOf(nodes, state, node) ?? [])].map(
    ([partner, via]): ClonedPartner => ({ partner, via }),
  );
  const clones = [...state.clones].flatMap(([partner, cloned]): readonly ClonedPartner[] => {
    const via = opener === undefined ? undefined : cloned.get(opener);
    return via !== undefined && (!own || partner < nodes.flow.values.length)
      ? [{ partner, via }]
      : [];
  });
  return [...sources, ...clones];
}
