/**
 * Which values of a flow hold a read of state (proposal 25B, rule 2): only those share a node with
 * the state code run unseen, or a disposal, opens; the relations by types find any other alike.
 *
 * - **Read of state:** read behind a handle, a call's result holding what is behind an input's
 *   handle, a cursor over such a value, a value made with such a part inside it, and whatever a
 *   copy or a variable hands one on to. A value from `clone` is a holder of its own.
 */

import type { OperationOf, ValueId } from '../../../surface/flow/flow-ir.ts';
import { isHandleType } from '../../../types/properties/handles.ts';
import type { CopyHolder } from '../../lifetimes/analysis/copy-openings.ts';
import type { SummaryAt } from '../blame.ts';
import type { CopyFlow } from '../flow-facts.ts';
import {
  argumentFilling,
  holdsPartsInside,
  ownParameterOf,
  producingCall,
} from '../flow-values.ts';
import { isBehind } from '../keeps.ts';

/**
 * Whether `holder`, a value of the flow, holds state it read: through a handle, as a call's result
 * holding what is behind an input's handle, or as a cursor over such a value. Only those share a
 * node with the state code run unseen opens; the relations by types find anything else alike.
 */
export function readsState(copy: CopyFlow, summaryAt: SummaryAt, holder: CopyHolder): boolean {
  const seen = new Set<ValueId>();
  const reads = (value: ValueId): boolean => {
    // A value from `clone` is a holder of its own, made to be held across what may change state.
    if (seen.has(value) || copy.fromClone(value)) {
      return false;
    }
    seen.add(value);
    if (copy.flow.values[value]?.kind === 'variable') {
      return copy
        .writersOf(value)
        .some(({ operation }) => operation.op === 'copy' && reads(operation.from));
    }
    const producer = copy.producerOf(value);
    switch (producer?.op) {
      case 'copy':
        return reads(producer.from);
      case 'read':
        // What a future gave is the future's, which holds state only as its call's result does.
        return producer.part.kind === 'behind' || reads(producer.from);
      case 'call':
        return callReadsState(copy, producer, summaryAt, reads);
      case 'make':
        return holdsPartsInside(producer.made) && producer.parts.some(reads);
      default:
        return false;
    }
  };
  if (holder.kind !== 'value') {
    return false;
  }
  // A function value read of state is state's own, which no write opens; one a call made over
  // state, a cursor, holds what it captured of it.
  if (copy.flow.values[holder.value]?.type?.kind === 'function') {
    const made = producingCall(copy, holder.value);
    return made !== undefined && callReadsState(copy, made, summaryAt, reads);
  }
  return reads(holder.value);
}

/** Whether a call's result holds state: behind an input's handle, or an argument's that does. */
function callReadsState(
  { flow }: CopyFlow,
  call: OperationOf<'call'>,
  summaryAt: SummaryAt,
  reads: (value: ValueId) => boolean,
): boolean {
  const summary = call.call.kind === 'function' ? summaryAt(call.call) : undefined;
  if (summary === undefined) {
    return false;
  }
  return summary.result.relations.some(({ input, relation }) => {
    if (relation === 'movedFrom') {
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
    const type = flow.values[argument]?.type;
    return type !== undefined && isHandleType(type) ? relation === 'reachedBy' : reads(argument);
  });
}
