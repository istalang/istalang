/**
 * The values a flow value steps back to over every write of it, at any depth: a variable's on each
 * branch alike, each step as its reader chooses (../../summaries/value-sources.ts names the steps).
 */

import { nodesReachedFrom } from '../../../../../../foundation/structures/graphs/reachable.ts';
import type { FlowFunction, Operation, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { usesOf } from '../../../../surface/flow/uses.ts';

/** `value` and the values of `flow` its writes step back to, by `back`, at any depth. */
export function walkedBack(
  flow: FlowFunction,
  value: ValueId,
  back: (operation: Operation) => readonly ValueId[],
): ReadonlySet<ValueId> {
  return nodesReachedFrom([value], (next: ValueId) => writesOf(flow, next).flatMap(back));
}

/** The operations of `flow` writing `value` whole. */
export function writesOf(flow: FlowFunction, value: ValueId): readonly Operation[] {
  return (usesOf(flow).writes.get(value) ?? []).flatMap(({ block, index }) => {
    const operation = flow.blocks[block]?.operations[index];
    return operation === undefined ? [] : [operation];
  });
}
