/**
 * What the analysis does at the `nodes` grain (grains/policy.ts) beyond what every grain does: an
 * unbounded value made holds its items behind its node; an item a cursor gives is read through what
 * it iterates; a write behind a node writes a handle's state or opens a node, and replacing a
 * handle's field moves out what was read out of it (proposal 25B, rule 5).
 */

import type { OperationOf, Place } from '../../../../surface/flow/flow-ir.ts';
import { isHandleType } from '../../../../types/properties/handles.ts';
import type { Holder } from '../body.ts';
import { isInputRooted, opened, written } from '../callers/inputs.ts';
import type { At } from '../state/bindings.ts';
import { holdItemsOf, materialize } from '../state/flow-state.ts';
import type { NodeId } from '../state/node-numbering.ts';
import { partReadKindOf } from '../state/paths.ts';
import { placeTarget } from '../state/places.ts';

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
  if (made.kind !== 'array' && made.kind !== 'map') {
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
    heapWritten(at, place, owner.holder);
  }
}

/**
 * What a write replacing a handle's field moves out of it (proposal 25B, rule 5): the values read out of the field's old value, with no wait between, which the new
 * value doesn't hold. The handle no longer holds them: they move. A wait ends the paths read
 * through a handle, so a value read before one is never moved by a write after it.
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
