/**
 * What the analysis does at the `nodes` grain (grains/policy.ts) beyond what every grain does: an
 * unbounded value made holds its items behind its node; an item a cursor gives is read through what
 * it iterates; a write behind a node writes a handle's state or opens a node, and replacing a
 * handle's field moves out what was read out of it (proposal 25B, rule 5).
 *
 * - **Sharing a node with state** (`stateShares`, proposal 25B, rule 2), which alone puts a value
 *   beside state code run unseen or a disposal opens (../copy-openings/index.ts): a read of state
 *   (`nodeOrigins`): a value read behind a handle, a call's result holding what is behind an
 *   input's handle or an argument reading state, a cursor over one, a value made with one inside
 *   it, and a copy of any; and a value written into state, by a write behind a handle, as a part
 *   of a handle made, or kept there by a callee (`sharedWithState`), with what it shares with. A function value joins only as
 *   a call's result, a cursor: one read of state is state's own, which no write opens. A result
 *   only sharing with what it was given, a `clone`'s, holds no read of state: it is a holder of its
 *   own, made to be held across what may change state.
 */

import type { FunctionCall } from '../../../../surface/calls/resolved-call.ts';
import type { Operation, OperationOf, Place } from '../../../../surface/flow/flow-ir.ts';
import { usesOf } from '../../../../surface/flow/uses.ts';
import { isHandleType } from '../../../../types/properties/handles.ts';
import type { Type } from '../../../../types/type/index.ts';
import { isBehindPart } from '../../../flow/behind-parts.ts';
import {
  holdsPartsInside,
  isOwnInput,
  keptInResultState,
  type ResultSource,
  type SourceReading,
  sourcesOf,
  type ValueSource,
} from '../../summaries/value-sources.ts';
import type { Holder } from '../body.ts';
import { isInputRooted, opened, written } from '../callers/inputs.ts';
import { namesState } from '../copy-openings/holders.ts';
import type { At } from '../state/bindings.ts';
import { holdItemsOf, materialize } from '../state/flow-state/index.ts';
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
 * node, the one the last item is read through, its root where that isn't named.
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
  const items = { ...place, path: place.path.slice(0, Math.max(last, 0)) };
  const node = placeNodeOf(at, items, (each) => materialize(analysis.nodes, state, each));
  const type = node === undefined ? undefined : analysis.nodes.typeOf(node);
  if (node === undefined || type === undefined) {
    opened(at, [holder.node], holder.type);
  } else {
    opened(at, [node], type);
  }
}

/**
 * Records that `value`, written into state, shares a node with it, as do the values it came from
 * and the values copied out of any of them (`cameFrom`): found by the flow, as reads of state are,
 * never by the relations by types; values holding an unbounded node by value, a handle only naming
 * state, and none naming state itself (`namesState`).
 */
export function sharedWithState(at: At, value: NodeId | undefined): void {
  if (value === undefined || !holdsNodeByValue(at, value)) {
    return;
  }
  const { analysis, state } = at;
  const sources = cameFrom(at, value, 'all');
  const size = analysis.nodes.flow.values.length;
  for (const each of state.reach.live()) {
    if (
      each < size &&
      !namesState(analysis.nodes, each) &&
      holdsNodeByValue(at, each) &&
      [...cameFrom(at, each, 'copies')].some((from) => sources.has(from))
    ) {
      state.stateShares.add(each);
    }
  }
}

/**
 * The values of the flow `value` came from, itself among them, stepping back as `sourcesOf` does:
 * through copies alone, or also through what it was read out of, made of (a collection's items
 * among them), or given to a call whose result holds it.
 */
function cameFrom(at: At, value: NodeId, through: 'copies' | 'all'): ReadonlySet<NodeId> {
  const { flow } = at.analysis.nodes;
  const summaryOf = (call: FunctionCall) => at.analysis.context.calleeSummary(call);
  const found = new Set<NodeId>();
  const pending = [value];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!found.has(next)) {
      found.add(next);
      for (const { block, index } of usesOf(flow).writes.get(next) ?? []) {
        const operation = flow.blocks[block]?.operations[index];
        if (operation !== undefined) {
          pending.push(...stepsBack(operation, { summaryOf }, through));
        }
      }
    }
  }
  return found;
}

/** The values `operation`'s value steps back to (`cameFrom`). */
function stepsBack(
  operation: Operation,
  reading: SourceReading,
  through: 'copies' | 'all',
): readonly NodeId[] {
  const sources = sourcesOf(operation, reading).flatMap((source) => stepBack(source, through));
  // A collection made holds its parts as items, nodes of their own `sourcesOf` steps over.
  return through === 'all' && operation.op === 'make' && !holdsPartsInside(operation.made)
    ? [...sources, ...operation.parts]
    : sources;
}

/** The value `source` steps back to (`cameFrom`). */
function stepBack(source: ValueSource, through: 'copies' | 'all'): readonly NodeId[] {
  switch (source.kind) {
    case 'copy':
      return [source.from];
    case 'part':
    case 'made':
      return through === 'all' ? [source.from] : [];
    case 'result':
      return through === 'all' && resultHoldsArgument(source) && source.argument !== undefined
        ? [source.argument]
        : [];
    default:
      return [];
  }
}

/** Whether a call's result holds what `source` passes, inside it, as a value made of it would. */
function resultHoldsArgument(source: ResultSource): boolean {
  return (
    !(source.items || source.behind) &&
    source.relation !== 'movedFrom' &&
    source.relation !== 'shares' &&
    isOwnInput(source)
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
  const sources = sourcesOf(operation, { summaryOf });
  if (readsState(at, sources, into)) {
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

/** Whether `into`, given by an operation of `sources`, holds a read of state (the banner). */
function readsState(
  { analysis, state }: At,
  sources: readonly ValueSource[],
  into: NodeId,
): boolean {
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
        return resultReadsState(analysis.nodes, source, reads);
      default:
        return false;
    }
  });
}

/** Whether a call's result holds state by `source`: behind an input's handle, or an argument that does. */
function resultReadsState(
  nodes: { readonly typeOf: (node: NodeId) => Type | undefined },
  source: ResultSource,
  reads: (value: NodeId) => boolean,
): boolean {
  // A result only sharing with an input, a `clone`'s, is a holder of its own of what it shares.
  if (source.items || source.relation === 'movedFrom' || source.relation === 'shares') {
    return false;
  }
  if (source.behind) {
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
