/**
 * What a call opens and writes at the `nodes` grain (proposal 25B, rule 5), as its summary says:
 * what the callee opens or writes of its inputs, opened or written in what the call bound them to
 * (../callers/inputs.ts). A place given by `&` that lies behind a handle is that handle's state, so
 * opening or reassigning it writes the handle.
 *
 * - **What a future opens later** (§7.3, rule 2): a variable lent by `&` to an async call stays lent
 *   until its frame ends, and its frames run at any wait meanwhile, so the place's value the
 *   callee opens is opened there too, past the holders made of it since the call. Only a variable is
 *   lent so (§7.3), which stays one place however often it is reassigned. An `await` of the future,
 *   or of a copy of it (../state/value-change.ts carries the lend), alone, or a `drop` of it, ends the
 *   lend, as it ends the future's frame (../../../../surface/flow/releases.ts `framesEndedBy`).
 */

import type { Operation } from '../../../../surface/flow/flow-ir.ts';
import { framesEndedBy } from '../../../../surface/flow/releases.ts';
import type { Type } from '../../../../types/type/index.ts';
import type { Input } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import { opened, written } from '../callers/inputs.ts';
import { noteCopyOpenings } from '../copy-openings/index.ts';
import type { At, Bound } from '../state/bindings.ts';
import type { FlowState } from '../state/flow-state/facts.ts';
import { materialize } from '../state/flow-state/index.ts';
import type { NodeId } from '../state/node-numbering.ts';
import { type Owner, placeNodeOf } from '../state/places.ts';

/** What a call's `summary` opens and writes, in what `bound` binds its inputs to. */
export function openedAndWritten(
  at: At,
  summary: Summary,
  {
    bound,
    substitute,
  }: { readonly bound: (input: Input) => Bound; readonly substitute: (type: Type) => Type },
): void {
  for (const opening of summary.opens) {
    const given = bound(opening.input);
    const { nodes, owner } = given;
    const type = substitute(opening.type);
    if (owner?.kind === 'heap') {
      heapOpened(at, { ...given, owner }, type);
    } else {
      const named = owner === undefined ? nodes : [...nodes, owner.variable];
      opened(at, { named, opener: given.handed }, type);
    }
  }
  for (const input of summary.reassigns) {
    reassigned(at, bound(input));
  }
  for (const write of summary.writes) {
    const { nodes, owner } = bound(write.input);
    const holders = owner?.kind === 'heap' ? [...nodes, owner.holder.node] : nodes;
    // A global's cell written, a transient's among them, may have its value opened in place.
    if (write.input.kind === 'global') {
      noteCopyOpenings(at, nodes, false);
    }
    written(at, holders, substitute(write.type));
  }
}

/**
 * A place given by `&` that the callee reassigns: behind a node, the node holding it written, and,
 * but in a variable's cell, what the grain does of a reassigned place (grains/policy.ts
 * `reassigned`).
 */
function reassigned(at: At, { owner, place }: Bound): void {
  if (owner?.kind !== 'heap') {
    return;
  }
  written(at, [owner.holder.node], owner.holder.type);
  // A cell is its variable's storage: reassigning it replaces the variable's value, opening none.
  if (place !== undefined && !at.analysis.nodes.isCellNode(owner.holder.node)) {
    at.analysis.context.policy.reassigned(at, place);
  }
}

/**
 * A place in a cell or a handle's state opened: the state written, and the value opened all the
 * same for the demands, a place's own value, an element its root only reaches among them. A
 * handle's is opened for this function's callers too, in the input paths naming it (`h->items`),
 * and so is a cell a closure captured, its maker's variable; a cell of this function's own is a
 * variable no caller reads in place.
 */
function heapOpened(
  at: At,
  { nodes, owner, place }: Bound & { readonly owner: Extract<Owner, { readonly kind: 'heap' }> },
  type: Type,
): void {
  const value =
    place === undefined
      ? undefined
      : placeNodeOf(at, place, (node) => materialize(at.analysis.nodes, at.state, node));
  if (value === undefined || isOwnCell(at, owner.holder.node)) {
    noteCopyOpenings(at, value === undefined ? nodes : [value], false);
  } else {
    opened(at, { named: [value] }, type);
  }
  written(at, [owner.holder.node], owner.holder.type);
}

/** Whether `node` is the cell of a variable of this function's own, not one it captured. */
function isOwnCell({ analysis }: At, node: NodeId): boolean {
  const { nodes } = analysis;
  return nodes.isCellNode(node) && !nodes.inputs.some((slot) => slot.node === node);
}

/** Notes that the future `into` an async call gives may open the places its callee opens. */
export function lendToFuture(
  { state }: At,
  into: NodeId,
  { summary, bound }: { readonly summary: Summary; readonly bound: (input: Input) => Bound },
): void {
  const places = summary.opens.flatMap(({ input }) => {
    const { place } = bound(input);
    return place === undefined ? [] : [place];
  });
  if (places.length > 0) {
    state.lends.set(into, { futures: new Set([into]), places: [...new Set(places)] });
  }
}

/** Where the caller waits: every future still lent a place may open its value. */
export function openLentAtWait(at: At): void {
  const { analysis, state } = at;
  const places = new Set([...state.lends.values()].flatMap((lend) => lend.places));
  const values = [...places].flatMap((place) => {
    const node = placeNodeOf(at, place, (each) => materialize(analysis.nodes, state, each));
    return node === undefined ? [] : [node];
  });
  if (values.length > 0) {
    noteCopyOpenings(at, values, false);
  }
}

/** Ends the lends of the futures whose frames `operation` ends (../../../../surface/flow/releases.ts). */
export function endLends(state: FlowState, operation: Operation): void {
  for (const future of framesEndedBy(operation)) {
    for (const [call, lend] of state.lends) {
      if (lend.futures.has(future)) {
        state.lends.delete(call);
      }
    }
  }
}
