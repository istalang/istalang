/**
 * What a call opens and writes at the `nodes` grain (proposal 25B, rule 5), as its summary says:
 * what the callee opens or writes of its inputs, opened or written in what the call bound them to
 * (../callers/inputs.ts). A place given by `&` that lies behind a handle is that handle's state, so
 * opening or reassigning it writes the handle.
 */

import type { Place } from '../../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../../types/type/index.ts';
import type { Input } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import { opened, written } from '../callers/inputs.ts';
import { noteCopyOpenings } from '../copy-openings.ts';
import type { At, Bound } from '../state/bindings.ts';
import { materialize } from '../state/flow-state.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { Owner } from '../state/places.ts';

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
    if (owner?.kind === 'heap') {
      heapOpened(at, { ...given, owner });
    } else {
      opened(
        at,
        owner === undefined ? nodes : [...nodes, owner.variable],
        substitute(opening.type),
      );
    }
  }
  for (const input of summary.reassigns) {
    const { owner } = bound(input);
    if (owner?.kind === 'heap') {
      written(at, [owner.holder.node], owner.holder.type);
    }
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
 * A place in a cell or a handle's state opened: the state written, and the value opened noted all
 * the same for the demands, a place's own value, an element its root only reaches among them.
 */
function heapOpened(
  at: At,
  { nodes, owner, place }: Bound & { readonly owner: Extract<Owner, { readonly kind: 'heap' }> },
): void {
  const value = place === undefined ? undefined : placeValueNode(at, place);
  noteCopyOpenings(at, value === undefined ? nodes : [value], false);
  written(at, [owner.holder.node], owner.holder.type);
}

/**
 * The node standing for the value a place given by `&` refers to, read along its path: the element
 * an `&xs[i]` opens is a node of its own at the `nodes` grain, which its root only reaches.
 */
function placeValueNode({ analysis, state }: At, place: Place): NodeId | undefined {
  const { nodes } = analysis;
  let node: NodeId = analysis.canonOf(state, place.root) ?? place.root;
  for (const { part } of place.path) {
    node = nodes.path(node, part, undefined);
    if (!(state.reach.isLive(node) || materialize(nodes, state, node))) {
      return undefined;
    }
  }
  return node;
}
