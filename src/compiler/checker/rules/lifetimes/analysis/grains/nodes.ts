/**
 * What the analysis does at the `nodes` grain (grains/policy.ts) beyond what every grain does: an
 * unbounded value made holds its items behind its node; an item a cursor gives is read through what
 * it iterates; a write behind a node writes a handle's state or opens a node, and replacing a
 * handle's field moves out what was read out of it (proposal 25B, rule 5).
 *
 * - **Sharing a node with state** (`stateShares`, proposal 25B, rule 2), which alone puts a value
 *   beside state code run unseen or a disposal opens (../copy-openings/index.ts): a read of state
 *   (`nodeOrigins`): a value read behind a handle, a call's result holding what is behind an
 *   input's handle or an argument reading state, what a function value the body knows gives of
 *   state (a closure it made, called here or by the callee it is passed to), a cursor over one, a value made with one inside
 *   it, and a copy of any; and a value written into state, by a write behind a handle, as a part
 *   of a handle made, or kept there by a callee (`sharedWithState`), with what it shares with. A function value joins only as
 *   a call's result, a cursor: one read of state is state's own, which no write opens. A result
 *   only sharing with what it was given, a `clone`'s, holds no read of state: it is a holder of its
 *   own, made to be held across what may change state. Neither does a value that can hold no node
 *   (`mayShareWithState`): an `Int` read behind a handle, so a value made with it inside shares
 *   nothing with state by it.
 */

import { memo } from '../../../../../../foundation/structures/memo/index.ts';
import type { FunctionCall } from '../../../../surface/calls/resolved-call.ts';
import type {
  FlowFunction,
  Operation,
  OperationOf,
  Place,
} from '../../../../surface/flow/flow-ir.ts';
import { isHandleType } from '../../../../types/properties/handles.ts';
import type { Type } from '../../../../types/type/index.ts';
import { isBehindPart } from '../../../flow/behind-parts.ts';
import { isBehind, type WitnessInput } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import {
  type BackSteps,
  holdsPartsInside,
  isOwnInput,
  keptInResultState,
  type ResultSource,
  sourcesOf,
  stepBack,
  type ValueSource,
} from '../../summaries/value-sources.ts';
import type { Holder } from '../body.ts';
import { isInputRooted, opened, written } from '../callers/inputs.ts';
import { mayHoldNode, namesState } from '../copy-openings/holders.ts';
import type { At } from '../state/bindings.ts';
import { holdItemsOf, materialize } from '../state/flow-state/index.ts';
import { walkedBack } from '../state/flow-writes.ts';
import type { NodeId } from '../state/node-numbering.ts';
import { partReadKindOf } from '../state/paths.ts';
import { placeNodeOf, placeTarget } from '../state/places.ts';

/** A part `part` a value `into` made holds, at `index` among its parts. */
export interface MadePart {
  readonly into: NodeId;
  readonly part: NodeId;
  readonly index: number;
}

/**
 * How an array or `Map` made holds its part: its items behind its node, and the items of a
 * collection spread into it; any other value as the `handles` grain holds it (`otherwise`).
 */
export function nodeMadePart(
  at: At,
  made: OperationOf<'make'>['made'],
  part: MadePart,
  otherwise: (at: At, made: OperationOf<'make'>['made'], part: MadePart) => void,
): void {
  if (holdsPartsInside(made)) {
    if (made.kind === 'handle') {
      sharedWithState(at, part.part);
    }
    otherwise(at, made, part);
  } else if (made.spreads.includes(part.index)) {
    holdItemsOf(at.state.reach, part.into, part.part);
  } else {
    at.state.reach.hold(part.into, part.part);
  }
}

/**
 * An item `into` a cursor gives: read through what it iterates while that lives, since the cursor
 * holds that collection's node, which no item is; else through the cursor.
 */
export function nodeItemRead(
  at: At,
  into: NodeId,
  { cursor, iterated }: { readonly cursor: NodeId; readonly iterated: readonly NodeId[] },
): void {
  const { state } = at;
  const live = iterated.filter((node) => state.reach.isLive(node));
  for (const each of live.length === 0 ? [cursor] : live) {
    const item = inputItem(at, each, into);
    if (item === undefined) {
      state.reach.readThrough(into, each);
    } else {
      state.reach.contain(into, item);
    }
  }
}

/**
 * The part a value `into` read through the input `node` is: an item of it, behind a handle or an
 * unbounded node, so what keeps the value keeps a part of the input, named after the read ends.
 * None where `node` is no input or part of one.
 */
export function inputItem(at: At, node: NodeId, into: NodeId): NodeId | undefined {
  const { analysis, state } = at;
  const { nodes } = analysis;
  if (!isInputRooted(nodes, node)) {
    return undefined;
  }
  const type = nodes.typeOf(node);
  const part = type !== undefined && isHandleType(type) ? 'behind' : 'item';
  const item = nodes.path(node, { kind: part }, nodes.typeOf(into));
  return state.reach.isLive(item) || materialize(nodes, state, item) ? item : undefined;
}

/**
 * What a write of `value` into `place` does, whatever it writes: behind a node, what it moves out
 * of a handle's field, and the handle's state it writes or the node it opens.
 */
export function nodeWrite(at: At, place: Place, value: NodeId): void {
  const { owner } = placeTarget(at.analysis, at.state, place);
  if (owner.kind === 'heap') {
    movedOut(at, place, value);
    heapWritten(at, place, owner.holder, value);
  }
}

/**
 * What a callee reassigning `place` by `&` does: behind a node, what a write there writes or opens
 * (`heapWritten`); its value isn't known here, so it moves nothing out.
 */
export function nodeReassigned(at: At, place: Place): void {
  const { owner } = placeTarget(at.analysis, at.state, place);
  if (owner.kind === 'heap') {
    heapWritten(at, place, owner.holder, undefined);
  }
}

/**
 * What a write replacing a handle's field moves out of it (proposal 25B, rule 5): the values read
 * out of the field's old value, with no wait between, which the new value doesn't hold. The handle
 * no longer holds them: they move. A wait ends the paths read through a handle, so a value read
 * before one is never moved by a write after it.
 */
function movedOut({ analysis, state }: At, place: Place, value: NodeId): void {
  const root = analysis.canonOf(state, place.root) ?? place.root;
  let field: NodeId | undefined = root;
  for (const { part } of place.path) {
    field = field === undefined ? undefined : analysis.nodes.knownPath(field, part);
  }
  if (field === undefined || field === root || !state.reach.isLive(field)) {
    return;
  }
  const replaced = field;
  const moved = state.reach
    .live()
    .filter(
      (node) =>
        node !== value &&
        state.reach.isReadOutOf(node, replaced) &&
        !state.reach.shares(node, value) &&
        !state.reach.aliases(node, value),
    );
  for (const node of moved) {
    state.reach.moveOut(node, root);
  }
}

/**
 * A write landing behind a node (../callers/inputs.ts): behind a handle it writes that handle's
 * state, `value` sharing a node with it from then on; into an unbounded node's items it opens that
 * node, the one the last item is read through. A path reading through no item, as a narrowed
 * `any` member's write-back does, opens the holder it lands behind, never its root, whose other
 * holders don't hold that node.
 */
function heapWritten(at: At, place: Place, holder: Holder, value: NodeId | undefined): void {
  const { analysis, state } = at;
  const { grain } = analysis.context.facts;
  const last = place.path.findLastIndex(({ part }) => partReadKindOf(part, grain) === 'through');
  const lastPart = place.path[last]?.part;
  if (lastPart !== undefined && isBehindPart(lastPart)) {
    sharedWithState(at, value);
    written(at, [holder.node], holder.type);
    return;
  }
  const items = { ...place, path: place.path.slice(0, last) };
  const node =
    last < 0
      ? undefined
      : placeNodeOf(at, items, (each) => materialize(analysis.nodes, state, each));
  const type = node === undefined ? undefined : analysis.nodes.typeOf(node);
  if (node === undefined || type === undefined) {
    opened(at, { named: [holder.node] }, holder.type);
  } else {
    opened(at, { named: [node] }, type);
  }
}

/**
 * Records that `value`, written into state, shares a node with it, as do the values it came from
 * (`cameFrom`) and the values copied out of any of them (`copiedFrom`): found by the flow, as reads
 * of state are; values holding an unbounded node by value, a handle only naming state, and none
 * naming state itself (`namesState`).
 *
 * Rejected: the reach state's shares, less the pairs related by types or through `clone`s. They
 * also relate what a call's summary only shares, where no value came from another, so a holder
 * the flow never handed anything to would count, with no `clone` to answer it.
 */
export function sharedWithState(at: At, value: NodeId | undefined): void {
  if (value === undefined || !holdsNodeByValue(at, value)) {
    return;
  }
  const { analysis, state } = at;
  const sources = cameFrom(at, value);
  const size = analysis.nodes.flow.values.length;
  for (const each of state.reach.live()) {
    if (
      each < size &&
      !namesState(analysis.nodes, each) &&
      holdsNodeByValue(at, each) &&
      [...copiedFrom(analysis.nodes.flow, each)].some((from) => sources.has(from))
    ) {
      state.stateShares.add(each);
    }
  }
}

/**
 * The values of the flow `value` came from, itself among them, stepping back over `sourcesOf`
 * through what it was copied or read out of, made of (a collection's items among them), or given
 * to a call whose result holds it inside.
 */
function cameFrom(at: At, value: NodeId): ReadonlySet<NodeId> {
  const reading = {
    flow: at.analysis.nodes.flow,
    summaryOf: (call: FunctionCall) => at.analysis.context.calleeSummary(call),
  };
  return walkedBack(at.analysis.nodes.flow, value, (operation) => {
    const sources = sourcesOf(operation, reading).flatMap((source) => stepBack(source, sharing));
    // A collection made holds its parts as items, nodes of their own `sourcesOf` steps over.
    return operation.op === 'make' && !holdsPartsInside(operation.made)
      ? [...sources, ...operation.parts]
      : sources;
  });
}

/** Whether a call's result and the own value of the argument `source` passes hold one node. */
function sharesArgumentNode(source: ResultSource): boolean {
  return (
    !(source.items || source.behind) &&
    source.relation !== 'movedFrom' &&
    source.relation !== 'shares' &&
    isOwnInput(source)
  );
}

/** What shares a node with a value one step back (`cameFrom`): a call's result holding it inside. */
const sharing: BackSteps = {
  part: true,
  made: true,
  iterated: false,
  result: sharesArgumentNode,
};

const copiedFromOfFlows = new WeakMap<FlowFunction, Map<NodeId, ReadonlySet<NodeId>>>();

/** The values of `flow` `value` was copied from, itself among them: the flow's alone, memoized. */
function copiedFrom(flow: FlowFunction, value: NodeId): ReadonlySet<NodeId> {
  return memo(
    memo(copiedFromOfFlows, flow, () => new Map()),
    value,
    () => walkedBack(flow, value, (operation) => (operation.op === 'copy' ? [operation.from] : [])),
  );
}

/** Whether `node` may hold an unbounded node by value, no handle naming it. */
function holdsNodeByValue({ analysis }: At, node: NodeId): boolean {
  const type = analysis.nodes.typeOf(node);
  return type !== undefined && !isHandleType(type) && analysis.context.facts.holdsUnbounded(type);
}

/**
 * Records whether the value `operation` gives shares a node with state by reading it, and the
 * arguments a call keeps in the state of the handle it gives (the banner).
 */
export function nodeOrigins(at: At, operation: Operation): void {
  const into = 'into' in operation ? operation.into : undefined;
  if (into === undefined) {
    return;
  }
  const summaryOf = (call: FunctionCall) => at.analysis.context.calleeSummary(call);
  const sources = sourcesOf(operation, {
    flow: at.analysis.nodes.flow,
    summaryOf,
    valueCalled: (callee) => knownSummaryOf(at, callee),
  });
  if (mayShareWithState(at, into) && readsState(at, sources, { operation, into })) {
    at.state.stateShares.add(into);
  } else {
    at.state.stateShares.delete(into);
  }
  const type = at.analysis.nodes.typeOf(into);
  const handle = type !== undefined && isHandleType(type);
  for (const source of sources) {
    if (source.kind === 'result' && keptInResultState(source, handle)) {
      sharedWithState(at, source.argument);
    }
  }
}

/** What calling the function value `callee` does, where the body knows the function it runs. */
function knownSummaryOf({ analysis, state }: At, callee: NodeId): Summary | undefined {
  const known = state.callees.get(callee);
  if (known?.kind === 'closure') {
    return known.summary;
  }
  return known?.kind === 'function' ? analysis.context.calleeSummary(known.call) : undefined;
}

/** Whether what the function value `callee` gives was read out of state, as far as the body knows. */
function givesState(at: At, callee: NodeId): boolean {
  const relations = knownSummaryOf(at, callee)?.result.relations ?? [];
  return relations.some(({ input, ofState }) => ofState === true || isBehind(input));
}

/**
 * Whether what the function the closure `operation` calls captured at `index` gives was read out
 * of state: the closure a body made, whose captures it knows.
 */
function capturedGivesState(at: At, operation: Operation, index: number | undefined): boolean {
  const known = operation.op === 'callValue' ? at.state.callees.get(operation.callee) : undefined;
  const captured =
    known?.kind === 'closure' && index !== undefined ? known.parts[index] : undefined;
  return captured !== undefined && givesState(at, captured);
}

/**
 * Whether what the witness standing for `witness` at the call `operation` gives was read out of
 * state: a function the call's instantiation names, by its summary; one only a caller names tells
 * nothing here, and that caller reads it at its own call.
 */
function witnessGivesState({ analysis }: At, operation: Operation, witness: WitnessInput): boolean {
  if (operation.op !== 'call' || operation.call.kind !== 'function') {
    return false;
  }
  const met = analysis.context.witnessFor(witness, operation.call);
  const relations =
    met?.kind === 'function' ? (analysis.context.calleeSummary(met)?.result.relations ?? []) : [];
  return relations.some(({ input, ofState }) => ofState === true || isBehind(input));
}

/**
 * Whether `value` may share a node with state at all: all but a value whose type is known and
 * holds no node. Wider than `holdsNodeByValue`, which asks who holds a node by value: a handle read
 * out of state names it, a function value read holds what it captured, and a future's frame holds
 * what its call was given (`mayHoldNode`), each a read of state its readers follow. Decided where
 * the value is given, not where a holder is read, so what is made of an `Int` read behind a handle
 * inherits no share from it.
 */
function mayShareWithState({ analysis }: At, value: NodeId): boolean {
  const type = analysis.nodes.typeOf(value);
  return (
    (type !== undefined && isHandleType(type)) || mayHoldNode(analysis, { kind: 'value', value })
  );
}

/** Whether `into`, given by an operation of `sources`, holds a read of state (the banner). */
function readsState(
  at: At,
  sources: readonly ValueSource[],
  { operation, into }: { readonly operation: Operation; readonly into: NodeId },
): boolean {
  const { analysis, state } = at;
  const reads = (value: NodeId) => state.stateShares.has(value);
  const isFunction = analysis.nodes.typeOf(into)?.kind === 'function';
  return sources.some((source) => {
    switch (source.kind) {
      case 'copy':
        return reads(source.from);
      case 'part':
        return !isFunction && (source.part.kind === 'behind' || reads(source.from));
      case 'made':
        return !isFunction && reads(source.from);
      case 'result':
        return (
          (source.invoked !== undefined && givesState(at, source.invoked)) ||
          capturedGivesState(at, operation, source.invokedCapture) ||
          (source.witness !== undefined && witnessGivesState(at, operation, source.witness)) ||
          resultReadsState(analysis.nodes, source, reads)
        );
      default:
        return false;
    }
  });
}

/**
 * Whether a call's result holds state by `source`: behind an input's handle, read out of state its
 * callee found behind one the input holds (`ResultRelation.ofState`), or an argument that does.
 */
function resultReadsState(
  nodes: { readonly typeOf: (node: NodeId) => Type | undefined },
  source: ResultSource,
  reads: (value: NodeId) => boolean,
): boolean {
  // A result only sharing with an input, a `clone`'s, is a holder of its own of what it shares.
  if (source.items || source.relation === 'movedFrom' || source.relation === 'shares') {
    return false;
  }
  if (source.behind || source.ofState) {
    return true;
  }
  const { argument, relation } = source;
  if (!isOwnInput(source) || argument === undefined) {
    return false;
  }
  // A handle reaching the result holds it in its state; a result holding the handle holds no
  // state by that, a handle being no node a write opens. A value holds it as a part.
  const type = nodes.typeOf(argument);
  return type !== undefined && isHandleType(type) ? relation === 'reachedBy' : reads(argument);
}
