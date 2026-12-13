/**
 * The analysis's state at a point (design.md §5.2): the reach relations
 * (reach-state.ts), which temporaries name a variable's or a path's value, so a read
 * through them names that path, and which nodes hold a function the body can tell the calls of
 * (`KnownFunction`), and which hold a future whose value is known apart from what the future holds
 * (`Given`).
 *
 * Paths join where they meet. A path read on one side only is read on the others too, as the
 * read would have found it there, so a part read in a loop's pass and again after the loop stays
 * one value (`materialize`); one whose root isn't there is left out. A cell's value the flow made
 * and never let escape is read again as that value (`madeContentOf`): a share with the cell is then
 * through what that value holds, never with it, whatever its type lets it be.
 */

import type { FunctionCall } from '../../../../surface/calls/resolved-call.ts';
import type {
  FlowFunction,
  OperationOf,
  Place,
  ValueId,
} from '../../../../surface/flow/flow-ir.ts';
import { usesOf } from '../../../../surface/flow/uses.ts';
import type { Summary } from '../../summaries/summary.ts';
import type { ResultRelation } from '../../summaries/summary-items.ts';
import { isInputRooted } from '../callers/inputs.ts';
import { relateByTypes } from '../unseen/index.ts';
import type { NodeId } from './node-numbering.ts';
import type { Nodes } from './nodes.ts';
import type { ReachState } from './reach-state.ts';
import { sourcesOf } from './value-change.ts';

/** A closure this body made: its function, what it does, and the nodes it captured. */
export interface MadeClosure {
  readonly kind: 'closure';
  readonly value: ValueId;
  readonly flow: FlowFunction;
  readonly summary: Summary;
  readonly parts: readonly NodeId[];
  readonly isAsync: boolean;
}

/**
 * A function value whose calls the body can tell: a closure it made, a function it named as a
 * value (../calls/callbacks/invocations.ts), or a cursor a native
 * `iterate` gives, which holds what it iterates (`iterated`), each of its calls giving an item of
 * that.
 */
type KnownFunction =
  | MadeClosure
  | { readonly kind: 'parameter'; readonly index: number }
  | { readonly kind: 'function'; readonly call: FunctionCall }
  | { readonly kind: 'items'; readonly iterated: readonly NodeId[] };

/** How a value relates to a node: a call's result to what it was given. */
export interface Given {
  readonly node: NodeId;
  readonly relation: ResultRelation['relation'];
}

/** What a future settles with, as a summary's `GivenValue` says, its inputs bound to nodes. */
export interface Settled {
  readonly relations: readonly Given[];
  readonly reachesItself: boolean;
}

export interface FlowState {
  readonly reach: ReachState;
  readonly canon: Map<ValueId, NodeId>;
  readonly callees: Map<NodeId, KnownFunction>;
  /** The futures whose value is known apart from what they hold. */
  readonly gives: Map<NodeId, Settled>;
  /**
   * The results whose parts are known apart, by part key, as their callee's summary relates each
   * (proposal 25B, S1): a read of such a part relates as it says, not as the whole does.
   */
  readonly parts: Map<NodeId, ReadonlyMap<string, Settled>>;
  /**
   * The places each async call not yet awaited was lent by `&` and opens, by the call's result
   * (../calls/future-lends.ts): its frames may open them at any wait.
   */
  readonly lends: Map<NodeId, FutureLend>;
  /** The values of the flow holding a read of state (../grains/nodes.ts `nodeOrigins`). */
  readonly stateReads: Set<NodeId>;
  /**
   * The values of the flow `clone` gave, each with the variables it was cloned from, which share
   * its node (../grains/nodes.ts `nodeOrigins`).
   */
  readonly clones: Map<NodeId, ReadonlySet<NodeId>>;
  /**
   * What each value the flow wrote whole of parts it holds directly was made of: through every
   * copy, and every struct, tuple or variant made of parts, the values written into it
   * (value-change.ts, ../operations.ts); absent for a value that is its own source.
   */
  readonly madeOf: Map<NodeId, readonly NodeId[]>;
}

/** The places an async call was lent and opens, and the copies of its future, which end it. */
interface FutureLend {
  readonly futures: ReadonlySet<NodeId>;
  readonly places: readonly Place[];
}

export function clonedState(state: FlowState): FlowState {
  return {
    reach: state.reach.clone(),
    canon: new Map(state.canon),
    callees: new Map(state.callees),
    gives: new Map(state.gives),
    parts: new Map(state.parts),
    lends: new Map(state.lends),
    stateReads: new Set(state.stateReads),
    clones: new Map(state.clones),
    madeOf: new Map(state.madeOf),
  };
}

/**
 * Reads the path `node` names into `state`, as reading it there would (`readThrough`, `readPart`);
 * a part of an input apart from its other parts, whose sharing its caller is required to see to
 * where a finding relies on it (../callers/inputs.ts). Where findings name inputs whole, in a
 * recursive group, no caller is required anything of its parts: they stay related through it, and
 * to each other as their types allow, since two parts of one value of different handle types can't
 * alias through it, yet one may reach the other.
 */
export function materialize(nodes: Nodes, state: FlowState, node: NodeId): boolean {
  const path = nodes.pathOf(node);
  if (path === undefined || path.kind === 'saved') {
    return false;
  }
  if (!(state.reach.isLive(path.root) || materialize(nodes, state, path.root))) {
    return false;
  }
  state.reach.fresh(node);
  const inputRooted = isInputRooted(nodes, path.root);
  const siblings = nodes.inputParts && inputRooted ? siblingsOf(nodes, state, node) : undefined;
  readByKind(state.reach, path.kind, {
    into: node,
    from: path.root,
    apart: siblings,
    made: path.kind === 'through' ? madeContentOf(nodes, state, path.root) : undefined,
  });
  if (!nodes.inputParts && inputRooted) {
    for (const sibling of siblingsOf(nodes, state, node)) {
      if (state.reach.isLive(sibling)) {
        relateByTypes(state, [node, nodes.reachOf(node)], [sibling, nodes.reachOf(sibling)]);
      }
    }
  }
  return true;
}

/**
 * What a part of an input is apart from: its root's other parts, the parts read of those, and
 * every value standing for one of them (`canon`), as a copy of a sibling does. A copy of the root
 * itself stays related: it holds the part.
 */
function siblingsOf(nodes: Nodes, state: FlowState, node: NodeId): ReadonlySet<NodeId> {
  const root = nodes.pathOf(node)?.root;
  const apart = new Set<NodeId>();
  const pending = root === undefined ? [] : nodes.pathsFrom(root).filter((each) => each !== node);
  while (pending.length > 0) {
    const each = pending.pop() as NodeId;
    if (!apart.has(each)) {
      apart.add(each);
      pending.push(...nodes.pathsFrom(each));
    }
  }
  for (const [value, named] of state.canon) {
    if (apart.has(named)) {
      apart.add(value);
    }
  }
  return apart;
}

/** What reaches a point where `states` meet. */
export function joinedStates(nodes: Nodes, states: readonly FlowState[]): FlowState {
  const paths = new Set(states.flatMap((state) => livePaths(nodes, state)));
  const completed = states.map((state) => {
    const missing = [...paths].filter((node) => !state.reach.isLive(node));
    if (missing.length === 0) {
      return state;
    }
    const copy = clonedState(state);
    for (const node of missing) {
      materialize(nodes, copy, node);
    }
    return copy;
  });
  const [first, ...rest] = completed as [FlowState, ...FlowState[]];
  const joined = clonedState(first);
  for (const other of rest) {
    joined.reach.join(other.reach);
    keepAgreeing(joined.canon, other.canon, Object.is);
    keepAgreeing(joined.callees, other.callees, sameKnown);
    keepAgreeing(joined.gives, other.gives, sameSettled);
    keepAgreeing(joined.parts, other.parts, sameParts);
    joinLends(joined.lends, other.lends);
    for (const each of other.stateReads) {
      joined.stateReads.add(each);
    }
    for (const [value, sources] of other.clones) {
      joined.clones.set(value, new Set([...(joined.clones.get(value) ?? []), ...sources]));
    }
    for (const value of new Set([...joined.madeOf.keys(), ...other.madeOf.keys()])) {
      joined.madeOf.set(value, [
        ...new Set([...sourcesOf(joined, value), ...sourcesOf(other, value)]),
      ]);
    }
  }
  return joined;
}

function livePaths(nodes: Nodes, state: FlowState): readonly NodeId[] {
  return nodes.allPaths().filter((node) => state.reach.isLive(node));
}

/** Whether `later`, a pass on from `earlier` at one point, adds nothing to it: states only grow. */
export function isSettled(earlier: FlowState, later: FlowState): boolean {
  return (
    later.reach.size() === earlier.reach.size() &&
    later.canon.size === earlier.canon.size &&
    later.callees.size === earlier.callees.size &&
    later.gives.size === earlier.gives.size &&
    later.stateReads.size === earlier.stateReads.size &&
    cloneCount(later) === cloneCount(earlier) &&
    madeCount(later) === madeCount(earlier) &&
    lentCount(later) === lentCount(earlier)
  );
}

/** How much `state` knows of what values were made of. */
function madeCount(state: FlowState): number {
  return [...state.madeOf.values()].reduce((count, sources) => count + sources.length, 0);
}

/** How much `state` knows of clones. */
function cloneCount(state: FlowState): number {
  return [...state.clones.values()].reduce((count, sources) => count + sources.size, 0);
}

/** How much `state` knows of lends. */
function lentCount(state: FlowState): number {
  return [...state.lends.values()].reduce(
    (count, { futures, places }) => count + futures.size + places.length,
    0,
  );
}

/** Adds `other`'s lends to `into`'s: a future may be lent on any path that meets here. */
function joinLends(into: Map<NodeId, FutureLend>, other: ReadonlyMap<NodeId, FutureLend>): void {
  for (const [call, lend] of other) {
    const found = into.get(call);
    into.set(
      call,
      found === undefined
        ? lend
        : {
            futures: new Set([...found.futures, ...lend.futures]),
            places: [...new Set([...found.places, ...lend.places])],
          },
    );
  }
}

/** Keeps in `into` only what `other` says alike. */
function keepAgreeing<Key, Value>(
  into: Map<Key, Value>,
  other: ReadonlyMap<Key, Value>,
  same: (first: Value, second: Value) => boolean,
): void {
  for (const [key, value] of into) {
    const found = other.get(key);
    if (found === undefined || !same(value, found)) {
      into.delete(key);
    }
  }
}

function sameParts(
  first: ReadonlyMap<string, Settled>,
  second: ReadonlyMap<string, Settled>,
): boolean {
  return (
    first.size === second.size &&
    [...first].every(([key, settled]) => {
      const other = second.get(key);
      return other !== undefined && sameSettled(settled, other);
    })
  );
}

function sameSettled(first: Settled, second: Settled): boolean {
  return (
    first.reachesItself === second.reachesItself &&
    first.relations.length === second.relations.length &&
    first.relations.every(
      (each, index) =>
        each.node === second.relations[index]?.node &&
        each.relation === second.relations[index]?.relation,
    )
  );
}

/** Whether two known functions are one: one closure made, or the items of one value. */
function sameKnown(first: KnownFunction, second: KnownFunction): boolean {
  if (first.kind === 'closure') {
    return second.kind === 'closure' && first.flow === second.flow && first.value === second.value;
  }
  if (first.kind === 'parameter') {
    return second.kind === 'parameter' && first.index === second.index;
  }
  if (first.kind === 'function') {
    return second.kind === 'function' && first.call === second.call;
  }
  return (
    second.kind === 'items' &&
    first.iterated.length === second.iterated.length &&
    first.iterated.every((node, index) => node === second.iterated[index])
  );
}

/**
 * `into` read out of `from` as `kind` says (paths.ts), related to none of `apart`; read through a
 * cell whose value is known to be `made`, that value.
 */
export function readByKind(
  reach: ReachState,
  kind: 'through' | 'part' | 'items',
  {
    into,
    from,
    apart,
    made,
  }: {
    readonly into: NodeId;
    readonly from: NodeId;
    readonly apart?: ReadonlySet<NodeId> | undefined;
    readonly made?: NodeId | undefined;
  },
): void {
  if (kind === 'through' && made !== undefined) {
    // What the cell holds is `made`, which nothing reaches but what reaches the cell
    // (`madeContentOf`): none of what the cell reaches behind it, which only its type lets it be.
    reach.addReach(from, into);
    reach.addWhole(into, from);
    reach.contain(into, made);
  } else if (kind === 'through') {
    reach.readThrough(into, from, apart);
  } else if (kind === 'part') {
    reach.readPart(into, from, apart);
  } else {
    holdItemsOf(reach, into, from);
  }
}

/** `into` holds the items of `from`'s (a spread, a rest): what they reach, never `from`'s node. */
export function holdItemsOf(reach: ReachState, into: NodeId, from: NodeId): void {
  for (const each of reach.reachedFrom(from).filter((node) => node !== into)) {
    reach.addReach(into, each);
  }
  for (const each of [from, ...reach.sharesOf(from)]) {
    reach.addShare(into, each);
  }
}

/**
 * Whether every value `value` was made of (`sourcesOf`) is a collection the flow made: a node no
 * input, global or callee had before. A struct, a tuple or a variant holds its parts inside its
 * node, so one made of an input's part is that input's too.
 */
function isMadeHere(nodes: Nodes, state: FlowState, value: NodeId): boolean {
  return sourcesOf(state, value).every((source) =>
    (usesOf(nodes.flow).writes.get(source) ?? []).every(({ block, index }) => {
      const operation = nodes.flow.blocks[block]?.operations[index];
      return operation?.op === 'make' && makesCollection(operation);
    }),
  );
}

/**
 * The variable whose value `cell` holds, a closure's capture of its cell included, where that is a
 * value the flow made (`isMadeHere`), which nothing outside the flow reaches while neither the cell
 * nor the variable escaped.
 */
function madeContentOf(nodes: Nodes, state: FlowState, cell: NodeId): NodeId | undefined {
  const { reach } = state;
  const variable = nodes.cellVariableOf(cell);
  return variable !== undefined &&
    reach.isLive(variable) &&
    !reach.isEscaped(cell) &&
    !reach.isEscaped(nodes.cell(variable)) &&
    !reach.isEscaped(variable) &&
    isMadeHere(nodes, state, variable)
    ? variable
    : undefined;
}

function makesCollection(operation: OperationOf<'make'>): boolean {
  return operation.made.kind === 'array' || operation.made.kind === 'map';
}
