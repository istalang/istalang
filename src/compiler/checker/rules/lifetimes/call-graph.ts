/**
 * The calls a function's code makes, as lifetimes reads them: the functions with code its body and
 * defaults call, witnesses included, and those of what they put into an `any`; and whether it also
 * calls code it can't see, a function value or a requirement no instance names a witness of yet,
 * which may run any function. One home for the edges and their incompleteness, so they never
 * disagree: summaries read the callees analyzed for callers among them (lifetimes.ts), a future's
 * transients every one (type-facts/transients.ts).
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { functionCallsWithin } from '../../surface/calls/call-walks.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import { codeBodiesOf, codeFlowsOf } from '../flow/function-code.ts';
import { hasCode } from './groups.ts';
import { witnessesConvertedIn, witnessesOf } from './summaries/dispatch.ts';

/** What a function's code calls (the banner). */
export interface CallsMade {
  readonly callees: readonly FunctionDeclaration[];
  /** Whether it also calls code it can't see. */
  readonly unseen: boolean;
}

/** What `caller`'s body and defaults call (the banner). */
export function callsMadeBy(checker: CheckerContext, caller: FunctionDeclaration): CallsMade {
  const calls = codeBodiesOf(checker, caller).flatMap((body) => body.madeCalls());
  const flows = codeFlowsOf(checker, caller);
  const witnesses = calls.map(({ call }) =>
    call.kind === 'requirement' ? witnessesOf(checker, call) : [],
  );
  const callees = new Set(
    [
      ...calls.flatMap(({ call }) => functionCallsWithin(call)),
      ...witnesses.flatMap((each) => each ?? []),
      ...flows.flatMap((flow) => witnessesConvertedIn(checker, flow)),
    ].map((each) => each.function),
  );
  return {
    callees: [...callees].filter(hasCode),
    unseen: witnesses.includes(undefined) || flows.some(callsValue),
  };
}

/** Whether `flow`, its nested functions' among it, calls a function value. */
function callsValue({ blocks }: FlowFunction): boolean {
  return blocks.some(({ operations }) =>
    operations.some(
      (operation) =>
        operation.op === 'callValue' ||
        (operation.op === 'make' &&
          operation.made.kind === 'closure' &&
          callsValue(operation.made.function)),
    ),
  );
}
