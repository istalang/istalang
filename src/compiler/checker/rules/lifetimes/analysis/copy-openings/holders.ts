/**
 * Who holds a node the `nodes` grain records an opening of, beside its opener (index.ts), as the
 * analysis knows them.
 *
 * - **A holder** is a value of the flow, a variable or a temporary, or state the flow doesn't own
 *   (`kept`): a capture, a handle's state, a global, all one to the demands, which count the flow's
 *   own holders against state. A parameter as given is its variable. A part
 *   read inside a value, or an item of a value's unbounded node, is held through that value, so the
 *   value stands for it. A handle holds what it reaches through its state, one holder however many
 *   hold the handle; a future's frames hold values of their own (../callers/summarize.ts
 *   `callReachOf`). A closure made here holds what it captured, each capture found on its own, a
 *   captured cell included: the cell is its variable's storage, which the closure keeps alive while
 *   it lives, never a second holder of that variable's value.
 * - **Clone partners:** what holds a node through `clone`s alone (../state/reach-state/, `via`), or
 *   shares the opener's own node so, noted apart with the values those `clone`s gave, whose copying
 *   is the demands' to judge (../../../copies/events.ts); one found plainly too is a holder. A
 *   disposal waits for them too.
 * - **Against state** only a value of the flow sharing a node with state, read of it or written
 *   into it, is a holder (`holdsAgainst`).
 * - **The opener's own storage** holds no second time: whatever stands for the same holder as the
 *   node opened (its containers, the parts read out of it, a temporary naming it), and the handle
 *   whose state is opened.
 */

import type { ValueId } from '../../../../surface/flow/flow-ir.ts';
import { isHandleType } from '../../../../types/properties/handles.ts';
import { clonesOf, futuresOf } from '../../../flow/given-values.ts';
import type { BodyAnalysis } from '../body.ts';
import type { FlowState } from '../state/flow-state/facts.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { Nodes } from '../state/nodes.ts';
import { readsBehindHandle } from '../state/paths.ts';
import type { Via } from '../state/reach-state/via.ts';
import type { OpeningBase } from './copy-record.ts';
import type { Located } from './index.ts';

/** State the flow doesn't own, all one holder to the demands (the banner). */
export const stateHolder: CopyHolder = { kind: 'kept' };

/** A holder found of an opened node: plainly, or through the `clone`s that gave `via` alone. */
interface FoundHolder {
  readonly holder: CopyHolder;
  readonly via: ReadonlySet<NodeId> | undefined;
}

/** A node opened by `opener`, its own node or not (`CopyOpening.own`). */
interface OpenedNode {
  readonly node: NodeId;
  readonly opener: CopyHolder;
  readonly own: boolean;
}

/** The holders of `node` beside `opener`, its own, apart from its clone partners (the banner). */
export function nodeHoldersOf(
  { analysis, state }: Located,
  { node, opener, own }: OpenedNode,
): Pick<OpeningBase, 'holders' | 'partners'> {
  const found = holdersOf({ analysis, state }, { node, opener, own });
  const holders = distinct(found.flatMap(({ holder, via }) => (via === undefined ? [holder] : [])));
  const partners = new Map<CopyHolder, Set<NodeId>>();
  for (const { holder, via } of found) {
    const known = [...partners.keys()].find((each) => sameHolder(each, holder)) ?? holder;
    if (via !== undefined && !holders.some((each) => sameHolder(each, holder))) {
      partners.set(known, new Set([...(partners.get(known) ?? []), ...via]));
    }
  }
  return { holders, partners: [...partners].map(([holder, via]) => ({ holder, via: [...via] })) };
}

/**
 * The holders of `node` beside `opener`, its own, in `state` (the banner): plainly, or through the
 * `clone`s that gave `via` alone; of the opener's own node, also what shares it through them.
 */
function holdersOf(
  { analysis, state }: Located,
  { node, opener, own }: OpenedNode,
): readonly FoundHolder[] {
  const { nodes, context } = analysis;
  const { givesFuture } = context;
  return state.reach.live().flatMap((other): readonly FoundHolder[] => {
    // A handle holds what it reaches through its state, one holder however many hold the handle;
    // a future's frames hold what its call was given, values of their own, and a variable's cell is
    // that variable.
    const type = nodes.typeOf(other);
    const throughState =
      type !== undefined && isHandleType(type) && !givesFuture(type) && !nodes.isCellNode(other);
    const holder = throughState ? stateHolder : holderOf(nodes, other, 'keeper');
    const storage = holderOf(nodes, other, 'storage');
    if (
      other === node ||
      holder === undefined ||
      (storage !== undefined && sameHolder(storage, opener)) ||
      (opener.kind === 'kept' && state.reach.isReadOutOf(node, other)) ||
      state.callees.get(other)?.kind === 'closure' ||
      !holdsAgainst(state, holder, opener)
    ) {
      return [];
    }
    const via = viaOf({ analysis, state }, { other, node, opener, own, state: throughState });
    return via === 'none' ? [] : [{ holder, via }];
  });
}

/**
 * How `other` holds `node`: plainly (no `via`), or through `clone`s alone, or, for the opener's
 * own node (its value or a part inside it), is one with it by a `clone`: shares it through a
 * `clone` the opener or `other` came from through copies (`clonesOf`), as a `clone` and what it was
 * cloned from are one node; none where neither, where it holds it only through a captured
 * variable's cell, that variable's storage, or, holding as a value rather than as state, only by
 * types, which only state can come to hold by (../state/reach-state/via.ts). A share through a value
 * a `clone` gave, put into another, is of what that holds.
 */
function viaOf(
  { analysis, state }: Located,
  {
    other,
    node,
    opener,
    own,
    state: asState,
  }: OpenedNode & { readonly other: NodeId; readonly state: boolean },
): FoundHolder['via'] | 'none' {
  const held = state.reach.heldBy(other, node);
  if (held !== false) {
    return held === 'plain' ? undefined : clonesAlone(held, asState);
  }
  const shared = own ? clonesAlone(state.reach.sharedVia(other, node), asState) : 'none';
  if (shared === undefined || shared === 'none') {
    return 'none';
  }
  const cloned = clonesOf(analysis.nodes.flow, analysis.context.isClone);
  const cameFrom = (value: NodeId) => [value, ...(cloned.get(value) ?? []).map(({ into }) => into)];
  const opened = opener.kind === 'value' ? cameFrom(opener.value) : [];
  const oneNode = [...opened, ...cameFrom(other)].some((each) => shared.has(each));
  return oneNode ? shared : 'none';
}

/**
 * The `clone`s `via` is through alone; `none` where it is through a captured variable's cell, or,
 * unless held `asState`, by types (`viaOf`).
 */
function clonesAlone(via: Via, asState: boolean): ReadonlySet<NodeId> | undefined | 'none' {
  if (via === undefined) {
    return undefined;
  }
  const sources = [...via];
  const other = sources.some(({ kind }) => kind === 'cell' || (kind === 'types' && !asState));
  return other
    ? 'none'
    : new Set(sources.flatMap((source) => (source.kind === 'clone' ? [source.node] : [])));
}

/**
 * Whether `holder` is one against `opener`: any, for a value of the flow opened; for state, a value
 * of the flow sharing a node with state, read of it or written into it (../grains/nodes.ts), since
 * only such a value does, whatever the relations by types find.
 */
function holdsAgainst(state: FlowState, holder: CopyHolder, opener: CopyHolder): boolean {
  return (
    opener.kind === 'value' || (holder.kind === 'value' && state.stateShares.has(holder.value))
  );
}

/**
 * The holder `node` stands for (the banner): a flow value (a variable's cell is its variable),
 * `kept` state, or none for a value a call computes itself. A closure holds what it captured; a
 * cell it captured is its variable's storage, which the closure keeps alive: as `storage` the
 * variable stands for it, as `keeper` the closure.
 */
export function holderOf(
  nodes: Nodes,
  node: NodeId,
  as: 'storage' | 'keeper',
): CopyHolder | undefined {
  if (node < 0) {
    return { kind: 'kept' };
  }
  if (node < nodes.flow.values.length) {
    return flowValueHolder(nodes, node);
  }
  const inCell = nodes.variableInCell(node);
  if (inCell !== undefined) {
    return { kind: 'value', value: inCell };
  }
  const slot = nodes.inputs.find((each) => each.node === node);
  if (slot !== undefined) {
    // A parameter as given is its variable's holder, which the demands judge by its words: the
    // caller's while plain, the flow's own once handed over (`mut`, `esc`).
    switch (slot.input.kind) {
      case 'parameter':
        return { kind: 'value', value: slot.value };
      case 'capture':
      case 'cell':
      case 'self':
      case 'global':
        return { kind: 'kept' };
      default:
        // What a call of a function input gives, or a watching handle may, is a value the flow is
        // handed, whose holders the demands meet where it is opened.
        return undefined;
    }
  }
  const read = nodes.pathOf(node);
  if (read === undefined) {
    return undefined;
  }
  if (read.part.kind === 'capture') {
    const cell = as === 'storage' && nodes.isCellNode(node);
    return holderOf(nodes, cell ? read.part.source : read.root, as);
  }
  if (read.kind === 'saved') {
    return undefined;
  }
  // Behind a handle is that handle's state; any other part, an item of an unbounded node, what a
  // variable's cell holds, or what a future gives, is held through what it was read out of: a
  // future holding what it gave lets go of it with the last holder of the future, and state
  // keeping the future is a holder of its own.
  if (readsBehindHandle(nodes, read)) {
    return { kind: 'kept' };
  }
  return holderOf(nodes, read.root, as);
}

/** The holder a value of the flow is: itself, but state where it names state (`namesState`). */
function flowValueHolder(nodes: Nodes, value: ValueId): CopyHolder {
  return namesState(nodes, value) ? stateHolder : { kind: 'value', value };
}

/**
 * Whether a value of the flow names state rather than holding a value of its own: a capture, state
 * the flow shares with the function making its closure, or a global, state every function shares.
 */
export function namesState(nodes: Pick<Nodes, 'flow'>, value: ValueId): boolean {
  return nodes.flow.captures.includes(value) || nodes.flow.values[value]?.kind === 'global';
}

function sameHolder(first: CopyHolder, second: CopyHolder): boolean {
  return first.kind === 'kept'
    ? second.kind === 'kept'
    : second.kind === 'value' && first.value === second.value;
}

/** One of each holder. */
function distinct(found: readonly CopyHolder[]): readonly CopyHolder[] {
  return found.filter(
    (each, index) => found.findIndex((other) => sameHolder(other, each)) === index,
  );
}

/**
 * Whether `holder` may hold a node at all: state, or a value of the flow whose type may hold an
 * unbounded node, a function value, holding what it captured, or an async call's future, whose
 * frame holds what its call was given.
 */
export function mayHoldNode({ nodes, context }: BodyAnalysis, holder: CopyHolder): boolean {
  if (holder.kind === 'kept') {
    return true;
  }
  const type = nodes.flow.values[holder.value]?.type;
  return (
    type === undefined ||
    context.facts.holdsUnbounded(type) ||
    type.kind === 'function' ||
    futuresOf(nodes.flow).has(holder.value)
  );
}

/** A holder of a node, as a demand reads it (the banner). */
export type CopyHolder =
  | { readonly kind: 'value'; readonly value: ValueId }
  | { readonly kind: 'kept' };

/** A holder sharing an opened node through `clone`s alone, with the values those `clone`s gave. */
export interface ClonePartner {
  readonly holder: CopyHolder;
  readonly via: readonly ValueId[];
}
