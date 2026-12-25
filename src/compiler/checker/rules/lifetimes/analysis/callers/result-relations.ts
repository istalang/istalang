/**
 * How a value a function returns relates to one of its inputs (callers/summarize.ts), as the reach
 * state stands where it returns: each relation that may hold, what a future's value has of them, and
 * whether the value was read out of state the input reaches.
 */

import type { ValueId } from '../../../../surface/flow/flow-ir.ts';
import type { ResultRelation } from '../../summaries/summary-items.ts';
import type { FlowState, Given } from '../state/flow-state/facts.ts';
import type { NodeId } from '../state/node-numbering.ts';

/**
 * `relation`, of the returned `value`, marked as a read of state (`ResultRelation.ofState`) where
 * the value shares a node with state and the input reaches it: it was read out of that input's
 * state, behind a handle it is or holds.
 */
export function readOfState(
  state: FlowState,
  value: ValueId,
  relation: ResultRelation,
): ResultRelation {
  return relation.relation === 'reachedBy' && state.stateShares.has(value)
    ? { ...relation, ofState: true }
    : relation;
}

/**
 * How a future's value relates to the input `node`, from how it relates to `given.node`: as that
 * node does, where it is the input or one with it, or within what the input reaches.
 */
export function givenRelations(
  state: FlowState,
  given: Given,
  node: NodeId,
): readonly ResultRelation['relation'][] {
  if (given.node === node || state.reach.aliases(given.node, node)) {
    return [given.relation];
  }
  if (state.reach.reaches(node, given.node)) {
    return [given.relation === 'movedFrom' ? 'movedFrom' : 'reachedBy'];
  }
  if (state.reach.reaches(given.node, node)) {
    return given.relation === 'reachedBy' ? ['shares'] : ['reaches'];
  }
  return state.reach.shares(given.node, node) ? ['shares'] : [];
}

/**
 * How the value `value` relates to the input `node`: each relation that may hold. One moved out of
 * the input, or out of what it reaches, is moved from it rather than reached by it.
 */
export function resultRelations(
  state: FlowState,
  value: NodeId,
  node: NodeId,
): readonly ResultRelation['relation'][] {
  const relations: ResultRelation['relation'][] = [];
  if (state.reach.aliases(value, node)) {
    relations.push('aliases');
  }
  if (state.reach.reaches(value, node)) {
    relations.push('reaches');
  }
  if (isMovedOut(state, value, node)) {
    relations.push('movedFrom');
  } else if (state.reach.reaches(node, value)) {
    relations.push('reachedBy');
  }
  if (relations.length === 0 && state.reach.shares(value, node)) {
    relations.push('shares');
  }
  return relations;
}

/** Whether `value` was moved out of the input `node`, or out of what it holds or reaches. */
function isMovedOut(state: FlowState, value: NodeId, node: NodeId): boolean {
  return state.reach
    .movedOutOf(value)
    .some(
      (whole) =>
        whole === node || state.reach.aliases(whole, node) || state.reach.reaches(node, whole),
    );
}
