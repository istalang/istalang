/**
 * What the analysis does at the `nodes` grain (grains/policy.ts) beyond what every grain does: an
 * unbounded value made holds its items behind its node; an item a cursor gives is read through what
 * it iterates; a write behind a node writes a handle's state or opens a node, and replacing a
 * handle's field moves out what was read out of it (proposal 25B, rule 5).
 *
 * - **A read of state** (`nodeOrigins`, proposal 25B, rule 2), which alone shares a node with
 *   state code run unseen or a disposal opens (../copy-openings.ts): a value read behind a handle,
 *   a call's result holding what is behind an input's handle or an argument reading state, a cursor
 *   over one, a value made with one inside it, and a copy of any. A function value joins
 *   only as a call's result, a cursor: one read of state is state's own, which no write opens. A
 *   result only sharing with what it was given, a `clone`'s, holds no read of state: it is a holder
 *   of its own, made to be held across what may change state.
 * - **A clone** (`nodeOrigins`): what `clone` gives, and each copy of it, shares its node with the
 *   variable it was cloned from and each variable holding that node there, holders the relations
 *   don't name, since the clone holds no part of it (rule 4). At the source's last use lowering
 *   hands the node on instead, the same node those variables hold.
 */

import { memo } from '../../../../../../foundation/structures/memo/index.ts';
import type {
  FlowFunction,
  Operation,
  OperationOf,
  Place,
  ValueId,
} from '../../../../surface/flow/flow-ir.ts';
import { isHandleType } from '../../../../types/properties/handles.ts';
import type { Type } from '../../../../types/type/index.ts';
import { clonedValuesOf } from '../../../flow/cloned-values.ts';
import { argumentFilling } from '../../../flow/passed-places.ts';
import { isBehind, ownParameterOf } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import type { BodyAnalysis, Holder } from '../body.ts';
import { isInputRooted, opened, written } from '../callers/inputs.ts';
import type { At } from '../state/bindings.ts';
import { holdItemsOf, materialize } from '../state/flow-state/index.ts';
import type { NodeId } from '../state/node-numbering.ts';
import { partReadKindOf } from '../state/paths.ts';
import { placeTarget } from '../state/places.ts';

/** What a `make` makes. */
type Made = OperationOf<'make'>['made'];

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
 * of a handle's field, and the handle's state it writes or the node it opens; a callee's
 * reassignment, whose value isn't known here, moves nothing out.
 */
export function nodeWrite(at: At, place: Place, value: NodeId | undefined): void {
  const { owner } = placeTarget(at.analysis, at.state, place);
  if (owner.kind === 'heap') {
    if (value !== undefined) {
      movedOut(at, place, value);
    }
    heapWritten(at, place, owner.holder);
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
 * state; into an unbounded node's items it opens that node.
 */
function heapWritten(at: At, place: Place, holder: Holder): void {
  const { grain } = at.analysis.context.facts;
  const last = place.path.findLast(({ part }) => partReadKindOf(part, grain) === 'through');
  if (last?.part.kind === 'behind' || last?.part.kind === 'given') {
    written(at, [holder.node], holder.type);
  } else {
    opened(at, [holder.node], holder.type);
  }
}

/**
 * Whether a value made as `made` holds its parts inside its own node: no collection, whose items
 * are nodes of their own (lifetimes/analysis/grains/nodes.ts).
 */
export function holdsPartsInside(
  made: Made,
): made is Exclude<Made, { readonly kind: 'array' | 'map' }> {
  return made.kind !== 'array' && made.kind !== 'map';
}

/** Records where the value `operation` gives, if any, came from (the banner). */
export function nodeOrigins(at: At, operation: Operation): void {
  const into = 'into' in operation ? operation.into : undefined;
  if (into === undefined) {
    return;
  }
  const { state } = at;
  if (readsState(at, operation, into)) {
    state.stateReads.add(into);
  } else {
    state.stateReads.delete(into);
  }
  const sources = clonedFrom(at, operation);
  if (sources.size > 0) {
    state.clones.set(into, sources);
  } else {
    state.clones.delete(into);
  }
}

/** Whether `into`, the value `operation` gives, holds a read of state (the banner). */
function readsState({ analysis, state }: At, operation: Operation, into: NodeId): boolean {
  const reads = (value: NodeId) => state.stateReads.has(value);
  const isFunction = analysis.nodes.typeOf(into)?.kind === 'function';
  switch (operation.op) {
    case 'read':
      return !isFunction && (operation.part.kind === 'behind' || reads(operation.from));
    case 'copy':
      return reads(operation.from);
    case 'make':
      return !isFunction && holdsPartsInside(operation.made) && operation.parts.some(reads);
    case 'call': {
      const { call } = operation;
      const summary = call.kind === 'function' ? analysis.context.calleeSummary(call) : undefined;
      return summary !== undefined && callReadsState(analysis.nodes, operation, summary, reads);
    }
    default:
      return false;
  }
}

/** The variables the value `operation` gives was cloned from (the banner), none if no clone. */
function clonedFrom({ analysis, state }: At, operation: Operation): ReadonlySet<NodeId> {
  const { flow } = analysis.nodes;
  if (!('into' in operation && clonesOf(analysis).has(operation.into))) {
    return new Set();
  }
  if (operation.op === 'copy') {
    return state.clones.get(operation.from) ?? new Set();
  }
  const [argument] = operation.op === 'call' ? operation.arguments : [];
  const source = argument?.kind === 'value' ? analysis.canonOf(state, argument.value) : undefined;
  if (source === undefined || flow.values[source]?.kind !== 'variable') {
    return new Set();
  }
  // Every variable holding the cloned value's node there shares it with the clone.
  const variables = flow.values.flatMap((value, each) =>
    value.kind === 'variable' && each !== source && state.reach.aliases(each, source) ? [each] : [],
  );
  return new Set([source, ...variables]);
}

const clones = new WeakMap<FlowFunction, ReadonlyMap<ValueId, unknown>>();

/** The values `clone` gives the flow `analysis` runs over (../../../flow/cloned-values.ts). */
function clonesOf({ nodes, context }: BodyAnalysis): ReadonlyMap<ValueId, unknown> {
  return memo(clones, nodes.flow, () =>
    clonedValuesOf(
      nodes.flow,
      ({ call }) => call.kind === 'function' && context.isClone(call.function),
    ),
  );
}

/** Whether `call`'s result holds state: behind an input's handle, or an argument that does. */
function callReadsState(
  nodes: { readonly typeOf: (node: NodeId) => Type | undefined },
  call: OperationOf<'call'>,
  summary: Summary,
  reads: (value: NodeId) => boolean,
): boolean {
  return summary.result.relations.some(({ input, relation }) => {
    // A result only sharing with an input, a `clone`'s, is a holder of its own of what it shares.
    if (relation === 'movedFrom' || relation === 'shares') {
      return false;
    }
    if (isBehind(input)) {
      return true;
    }
    const index = ownParameterOf(input);
    const argument = index === undefined ? undefined : argumentFilling(call, index);
    if (argument === undefined) {
      return false;
    }
    // A handle reaching the result holds it in its state; a result holding the handle holds no
    // state by that, a handle being no node a write opens. A value holds it as a part.
    const type = nodes.typeOf(argument);
    return type !== undefined && isHandleType(type) ? relation === 'reachedBy' : reads(argument);
  });
}
