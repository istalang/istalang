/**
 * What a call of a function value runs, noted for the copy demands as the body's recording run
 * knows it (`FlowState.callees`): the one answer both rules read, so a function value's keeps and
 * what it gives of state are judged of the same function.
 */

import type { OperationOf } from '../../../../surface/flow/flow-ir.ts';
import { knownSummaryOf } from '../grains/state-reads.ts';
import type { At } from '../state/bindings.ts';

/**
 * Records what `call` runs for the copy demands, where the body knows it; a call its passes
 * disagree on is left out.
 */
export function noteValueCall(at: At, call: OperationOf<'callValue'>): void {
  const { analysis, state } = at;
  if (!analysis.recording) {
    return;
  }
  const known = state.callees.get(call.callee);
  const summary = knownSummaryOf(at, call.callee);
  if (summary === undefined) {
    analysis.copies.valueCalls.delete(call);
  } else {
    const captured = known?.kind === 'closure' ? known.parts : [];
    analysis.copies.valueCalls.set(call, { summary, captured });
  }
}
