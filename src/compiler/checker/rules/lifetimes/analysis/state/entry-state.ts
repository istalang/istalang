/**
 * The state a function's analysis starts in (design.md §5.2): its inputs as given, unrelated and
 * reachable from its callers, and the pairs their types allow at all.
 *
 * - **Its inputs start unrelated,** so anything that relates two of them by the time it returns is
 *   an effect of the call (../index.ts).
 * - **What is read out of the inputs,** and their parts, is followed back to them: findings are
 *   lifted only to those (../callers/inputs.ts).
 */

import { memo } from '../../../../../../foundation/structures/memo/index.ts';
import { isFunctionValueInput } from '../../input.ts';
import { mayHoldOne, mayReach, mayReachOne } from '../../type-facts/reach.ts';
import type { BodyAnalysis } from '../body.ts';
import { isInputRooted } from '../callers/inputs.ts';
import type { ReachPairs } from '../cycles/reach-pairs.ts';
import { emptyState, type FlowState } from './flow-state/facts.ts';
import type { NodeId } from './node-numbering.ts';
import type { InputSlot, Nodes } from './nodes.ts';
import type { Allowed } from './reach-state/allowed.ts';
import { ReachState } from './reach-state/index.ts';

/**
 * The state the function starts in: each input as given, reachable from its callers, related to
 * nothing but what holds it (a cell its value, its own closure what it captured), and each
 * variable that starts as one a copy of it. A variable's cell holds what the variable starts as:
 * what the function captured, or a transient's own value, as the calls it is nested in left it.
 */
export function entryState(analysis: BodyAnalysis): FlowState {
  const { nodes } = analysis;
  const reach = ReachState.relatingNothing(allowedBy(nodes, analysis.context.facts.pairs));
  const tracked = nodes.inputs.filter(
    (slot) => slot.input.kind !== 'invocation' && nodes.isTracked(slot.node),
  );
  for (const slot of tracked) {
    reach.fresh(slot.node);
    reach.markEscaped(slot.node);
  }
  for (const slot of tracked) {
    if (nodes.isCellNode(slot.node)) {
      holdContent(nodes, reach, { cell: slot, inputs: tracked });
    } else {
      reach.copy(slot.value, slot.node);
    }
  }
  const own = tracked.find(({ input }) => input.kind === 'self');
  if (own !== undefined) {
    for (const slot of tracked) {
      if (slot.input.kind === 'cell' || slot.input.kind === 'capture') {
        reach.hold(own.node, slot.node);
      }
    }
  }
  return inputsAtEntry(nodes, reach);
}

function inputsAtEntry(nodes: Nodes, reach: ReachState): FlowState {
  const state = emptyState(reach);
  for (const { input, value, type } of nodes.inputs) {
    if (isFunctionValueInput(input) && type?.kind === 'function') {
      state.callees.set(value, { kind: input.kind, index: input.index });
    }
  }
  return state;
}

/** `cell`, an input at a variable's cell, holding what the variable starts as. */
function holdContent(
  nodes: Nodes,
  reach: ReachState,
  { cell, inputs }: { readonly cell: InputSlot; readonly inputs: readonly InputSlot[] },
): void {
  const captured = inputs.find(
    ({ input, value }) => input.kind === 'capture' && value === cell.value,
  );
  const content = captured?.node ?? givenContent(nodes, reach, cell);
  if (content !== undefined) {
    reach.hold(cell.node, content);
  }
}

/**
 * What a cell no capture fills holds as given, a transient's: the part behind the global its cell
 * is, as the calls it is nested in left it, which its variable starts as.
 */
function givenContent(nodes: Nodes, reach: ReachState, slot: InputSlot): NodeId | undefined {
  const type = nodes.typeOf(slot.value);
  if (type === undefined) {
    return undefined;
  }
  const content = nodes.path(slot.node, { kind: 'behind' }, type);
  reach.fresh(content);
  reach.markEscaped(content);
  reach.copy(slot.value, content);
  return content;
}

/**
 * The pairs `nodes`' types allow: a node whose type isn't known allows any. What is read out of
 * the function's inputs, and their parts, is followed back to them: findings are lifted only to
 * those (../callers/inputs.ts). A captured variable's cell, a capture of it among them, is one.
 */
function allowedBy(nodes: Nodes, pairs: ReachPairs): Allowed {
  const numbers = new Map<NodeId, number>();
  const numberOf = (node: NodeId) => memo(numbers, node, () => pairs.numberOf(nodes.reachOf(node)));
  const wholes = new Map<NodeId, boolean>();
  return {
    reach: (from, to) => pairs.allows(mayReach, numberOf(from), numberOf(to)),
    alias: (first, second) => pairs.allows(mayHoldOne, numberOf(first), numberOf(second)),
    share: (first, second) => pairs.allows(mayReachOne, numberOf(first), numberOf(second)),
    whole: (node) =>
      memo(
        wholes,
        node,
        () =>
          isInputRooted(nodes, node) ||
          nodes.inputs.some((slot) => slot.node === node || slot.value === node),
      ),
    cell: (node) => nodes.isCellNode(node),
  };
}
