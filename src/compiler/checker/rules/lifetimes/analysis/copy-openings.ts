/**
 * What the `nodes` grain records for the copy demands (proposal 25B, rule 2; ../../copies/): at each
 * node an operation opens, or code it runs unseen may open, the other holders that node has there,
 * as the analysis knows them: each holds the node, directly or through what it holds, and the
 * demands take them as found, deciding only which still hold there (liveness, held reads) and which
 * came from `clone`, off the flow.
 *
 * - **A holder** is a value of the flow, a variable or a temporary, or state the flow doesn't own
 *   (`kept`): a capture, a handle's state, a global, all one to the demands, which count the flow's
 *   own holders against state. A parameter as given is its variable. A part
 *   read inside a value, or an item of a value's unbounded node, is held through that value, so the
 *   value stands for it. A handle holds what it reaches through its state, one holder however many
 *   hold the handle; a future's frames hold values of their own (callers/summarize.ts
 *   `callReachOf`). A closure made here holds what it captured, each capture found on its own, a
 *   captured cell included: the cell is its variable's storage, which the closure keeps alive while
 *   it lives, never a second holder of that variable's value.
 * - **Clone partners:** what holds a node through `clone`s alone (state/reach-state/, `via`), or
 *   shares the opener's own node so, noted apart with the values those `clone`s gave, whose
 *   copying is the demands' to judge (../../copies/events.ts); one found plainly too is a holder.
 *   A disposal waits for them too.
 * - **Against state** only a value of the flow sharing a node with state, read of it or written
 *   into it, is a holder (`holdsAgainst`).
 * - **The opener's own storage** holds no second time: whatever stands for the same holder as the
 *   node opened (its containers, the parts read out of it, a temporary naming it), and the handle
 *   whose state is opened.
 * - **Code run unseen** (other executions at a wait, a call of a function value nobody sees) may
 *   open what it reaches and doesn't only read (unseen/index.ts), each such node an opening whose
 *   opener is that node's own holder.
 * - **A disposal** a holder letting go of a value that may reach a disposable may run (proposal
 *   25B, rule 6: a release, a write replacing a part, a reassignment, the function's end) is code
 *   nobody sees opening state, its holders the values alive there sharing a node with it but one
 *   handed into the place or variable let go of. It notes what it lets go of (`LetGo`), each value,
 *   or a place's old value, with the other holders of its node, found as an opening's are, and a
 *   value sharing a node with state held by state too; the demands decide where one runs, and which of those still
 *   hold as it does (../../copies/holders/disposals.ts).
 */

import { transientsOf } from '../../../surface/flow/flow-graph.ts';
import type { FlowBlock, Operation, ValueId } from '../../../surface/flow/flow-ir.ts';
import { isHandleType } from '../../../types/properties/handles.ts';
import { clonesOf, futuresOf } from '../../flow/given-values.ts';
import type { BodyAnalysis } from './body.ts';
import type { FlowState } from './state/flow-state/facts.ts';
import type { NodeId } from './state/node-numbering.ts';
import type { Nodes } from './state/nodes.ts';
import { readsBehindHandle } from './state/paths.ts';
import type { Via } from './state/reach-state/via.ts';

/** An opening as noted, before the run says where it was made. */
type NotedOpening = Omit<OpeningBase, 'at'> & OpenedBy;

/** Where an opening is made: at an operation, or at a returning block's exit. */
export type OpeningAt =
  | { readonly kind: 'operation'; readonly operation: Operation }
  | { readonly kind: 'exit'; readonly block: FlowBlock };

/**
 * What opens: the operation itself, code it runs that nobody sees, or a disposal, with what it lets
 * go of (the banner).
 */
type OpenedBy =
  | { readonly by: 'operation' | 'unseen' }
  | { readonly by: 'disposal'; readonly letGo: readonly LetGo[] };

/**
 * What a body's recording run notes for the copy demands: the openings each operation, and each
 * returning exit, made, which the run (index.ts), knowing where, settles once it has run.
 */
export class CopyRecord {
  readonly openings: CopyOpening[] = [];
  readonly #noted: NotedOpening[] = [];

  /** Notes an opening of the operation or exit running. */
  note(opening: NotedOpening): void {
    this.#noted.push(opening);
  }

  /** Records what was noted as `operation`'s openings. */
  ran(operation: Operation): void {
    this.#settle({ kind: 'operation', operation });
  }

  /** Records what was noted as the openings of `block`'s returning exit. */
  exited(block: FlowBlock): void {
    this.#settle({ kind: 'exit', block });
  }

  #settle(at: OpeningAt): void {
    this.openings.push(...this.#noted.map((noted) => ({ ...noted, at })));
    this.#noted.length = 0;
  }
}

/** State the flow doesn't own, all one holder to the demands (the banner). */
const stateHolder: CopyHolder = { kind: 'kept' };

/** A holder of a node, as a demand reads it (the banner). */
export type CopyHolder =
  | { readonly kind: 'value'; readonly value: ValueId }
  | { readonly kind: 'kept' };

/** A node opened where `at` says, with its holders there. */
interface OpeningBase {
  readonly at: OpeningAt;
  readonly opener: CopyHolder;
  /**
   * Whether the node opened is its opener's own: the value, or a part inside it; not an item of an
   * unbounded node it holds, a node of its own.
   */
  readonly own: boolean;
  readonly holders: readonly CopyHolder[];
  /** The holders sharing it through `clone`s alone (the banner), none of `holders`. */
  readonly partners: readonly ClonePartner[];
}

/** A holder sharing an opened node through `clone`s alone, with the values those `clone`s gave. */
export interface ClonePartner {
  readonly holder: CopyHolder;
  readonly via: readonly ValueId[];
}

/** A node opened, by what `by` says (`OpenedBy`). */
export type CopyOpening = OpeningBase & OpenedBy;

/**
 * A node a disposal may let go of, with the other holders of it there, found as an opening's are: a
 * value of the flow, or the old value of a place a write replaces.
 */
type LetGo =
  | { readonly kind: 'value'; readonly value: ValueId; readonly holders: readonly CopyHolder[] }
  | { readonly kind: 'replaced'; readonly holders: readonly CopyHolder[] };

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

/** Where an opening is noted: its analysis, and its state there. */
interface Located {
  readonly analysis: BodyAnalysis;
  readonly state: FlowState;
}

/**
 * Notes, on the recording run of a grain that records them, that the operation running opens
 * `opened`, or that code it runs unseen may (`unseen`).
 */
export function noteCopyOpenings(
  { analysis, state }: Located,
  opened: readonly NodeId[],
  unseen: boolean,
): void {
  if (!(analysis.recording && analysis.context.policy.recordsCopies)) {
    return;
  }
  const { nodes } = analysis;
  // A handle is opened through its state, which the node behind it stands for where it is named,
  // and so is a cell, and any value holding no unbounded node by value, which holds what is opened
  // only behind a handle; a transient's cell, the global every execution shares, through the value
  // the transient names in the flow.
  const values = opened
    .map((node) => transientOf(nodes, node) ?? node)
    .filter((node) => {
      const type = nodes.typeOf(node);
      return type === undefined || analysis.context.facts.holdsUnbounded(type);
    });
  for (const node of values) {
    const opener = holderOf(nodes, node, 'storage');
    // Unseen code opens state; a value of the flow it reaches is opened through that state.
    if (opener !== undefined && !(unseen && opener.kind === 'value')) {
      const own = isOwnNode(nodes, node);
      const found = nodeHoldersOf({ analysis, state }, { node, opener, own });
      const holds = (holder: CopyHolder) => mayHoldNode(analysis, holder);
      analysis.copies.note({
        opener,
        own,
        holders: found.holders.filter(holds),
        partners: found.partners.filter(({ holder }) => holds(holder)),
        by: unseen ? 'unseen' : 'operation',
      });
    }
  }
}

/** The holders of `node` beside `opener`, its own, apart from its clone partners (the banner). */
function nodeHoldersOf(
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
    const via = viaOf({ analysis, state }, { other, node, opener, own });
    return via === 'none' ? [] : [{ holder, via }];
  });
}

/**
 * How `other` holds `node`: plainly (no `via`), or through `clone`s alone, or, for the opener's
 * own node (its value or a part inside it), is one with it by a `clone`: shares it through a
 * `clone` the opener or `other` came from through copies (`clonesOf`), as a `clone` and what it was
 * cloned from are one node; none where neither, or where it holds it only through a captured
 * variable's cell, that variable's storage, never a second holder. A share through a value a
 * `clone` gave, put into another, is of what that holds.
 */
function viaOf(
  { analysis, state }: Located,
  { other, node, opener, own }: OpenedNode & { readonly other: NodeId },
): FoundHolder['via'] | 'none' {
  const held = state.reach.heldBy(other, node);
  if (held !== false) {
    return held === 'plain' ? undefined : clonesAlone(held);
  }
  const shared = own ? clonesAlone(state.reach.sharedVia(other, node)) : 'none';
  if (shared === undefined || shared === 'none') {
    return 'none';
  }
  const cloned = clonesOf(analysis.nodes.flow, analysis.context.isClone);
  const cameFrom = (value: NodeId) => [value, ...(cloned.get(value) ?? []).map(({ into }) => into)];
  const opened = opener.kind === 'value' ? cameFrom(opener.value) : [];
  const oneNode = [...opened, ...cameFrom(other)].some((each) => shared.has(each));
  return oneNode ? shared : 'none';
}

/** The `clone`s `via` is through alone; `none` where it is through a captured variable's cell. */
function clonesAlone(via: Via): ReadonlySet<NodeId> | undefined | 'none' {
  if (via === undefined) {
    return undefined;
  }
  return via.cells.size > 0 ? 'none' : via.clones;
}

/**
 * Whether `holder` is one against `opener`: any, for a value of the flow opened; for state, a value
 * of the flow sharing a node with state, read of it or written into it (grains/nodes.ts), since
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
function holderOf(nodes: Nodes, node: NodeId, as: 'storage' | 'keeper'): CopyHolder | undefined {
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

/** The transient whose cell `node` is, if it is one. */
function transientOf(nodes: Nodes, node: NodeId): ValueId | undefined {
  const variable = nodes.variableInCell(node);
  return variable !== undefined && transientsOf(nodes.flow).includes(variable)
    ? variable
    : undefined;
}

/** Whether `node` is a value's own node: the value, or read inside it, never through a node. */
function isOwnNode(nodes: Nodes, node: NodeId): boolean {
  const read = nodes.pathOf(node);
  return read === undefined || (read.kind === 'part' && isOwnNode(nodes, read.root));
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
 * Notes, where code nobody sees runs, that it may open state the flow shares a node with whatever
 * node of it is still named: every value of the flow alive there sharing one is a holder it may
 * open past.
 */
export function noteStateOpening(located: Located): void {
  if (records(located)) {
    noteStateOpened(located, () => false, { by: 'unseen' });
  }
}

/**
 * Notes that a disposal may run here (the banner), opening state as code nobody sees does, past
 * every value of the flow alive here but one `handedOn` into what lets go of its old value, letting
 * go of the values of the flow `letting`.
 */
export function noteDisposalOpening(
  located: Located,
  {
    handedOn,
    letting,
  }: { readonly handedOn: (value: ValueId) => boolean; readonly letting: readonly NodeId[] },
): void {
  if (!records(located)) {
    return;
  }
  const { analysis, state } = located;
  const letGo = letting.flatMap((value): readonly LetGo[] => {
    const opener = holderOf(analysis.nodes, value, 'storage');
    if (opener === undefined || !state.reach.isLive(value)) {
      return [];
    }
    // A value sharing a node with state is held by that state, whoever else holds it.
    const found = nodeHoldersOf(located, { node: value, opener, own: true });
    const others = [...found.holders, ...found.partners.map(({ holder }) => holder)];
    const holders = state.stateShares.has(value) ? [...others, stateHolder] : others;
    return [{ kind: 'value', value, holders }];
  });
  noteStateOpened(located, handedOn, { by: 'disposal', letGo });
}

/**
 * Notes that a write replacing what `node`, a place's value, holds may run a disposal, past the
 * holders of that value but `root`, the place's, and the value `written` there.
 */
export function noteReplacedOpening(
  located: Located,
  {
    node,
    root,
    written,
  }: { readonly node: NodeId; readonly root: NodeId; readonly written: ValueId },
): void {
  if (!records(located)) {
    return;
  }
  const opener = holderOf(located.analysis.nodes, root, 'storage') ?? stateHolder;
  const found = nodeHoldersOf(located, { node, opener, own: false });
  const holders = [...found.holders, ...found.partners.map(({ holder }) => holder)].filter(
    (holder) => !(holder.kind === 'value' && holder.value === written),
  );
  noteStateOpened(located, (value) => value === written, {
    by: 'disposal',
    letGo: [{ kind: 'replaced', holders }],
  });
}

/**
 * Whether `holder` may hold a node at all: state, or a value of the flow whose type may hold an
 * unbounded node, a function value, holding what it captured, or an async call's future, whose
 * frame holds what its call was given.
 */
function mayHoldNode({ nodes, context }: BodyAnalysis, holder: CopyHolder): boolean {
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

/** Whether the run `located` is on records the copy demands' openings. */
function records({ analysis }: Located): boolean {
  return analysis.recording && analysis.context.policy.recordsCopies;
}

/** Notes state opened as `opened` says, past every value of the flow alive here but one `passed`. */
function noteStateOpened(
  { analysis, state }: Located,
  passed: (value: ValueId) => boolean,
  opened: OpenedBy,
): void {
  const size = analysis.nodes.flow.values.length;
  const holders = state.reach
    .live()
    .filter(
      (node) =>
        node >= 0 &&
        node < size &&
        !namesState(analysis.nodes, node) &&
        !passed(node) &&
        state.stateShares.has(node),
    )
    .map((value): CopyHolder => ({ kind: 'value', value }))
    .filter((holder) => mayHoldNode(analysis, holder));
  analysis.copies.note({ opener: stateHolder, own: true, holders, partners: [], ...opened });
}
