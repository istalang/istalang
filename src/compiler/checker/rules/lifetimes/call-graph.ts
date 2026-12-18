/**
 * The calls a function's code makes, as lifetimes reads them: the functions with code its body and
 * defaults call, witnesses included, and those of what they put into an `any`; and whether it also
 * calls code it can't see, a function value or a requirement no instance names a witness of yet.
 * One home for the edges and their incompleteness, so they never disagree: summaries read the
 * callees analyzed for callers among them (lifetimes.ts), a future's transients every one
 * (type-facts/transients.ts).
 *
 * - **What code can't see may run** is only what some code hands it (`handedOn`, §16): a function
 *   named as a value, what a closure's code calls, and a witness a call instantiates its callee
 *   with or a conversion puts into an `any`, which generic code and `any` values call unseen. A
 *   requirement named as a value is one of those witnesses where none is known here.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { callsMadeWith, functionCallsWithin } from '../../surface/calls/call-walks.ts';
import type { ResolvedCall } from '../../surface/calls/resolved-call.ts';
import type { FlowFunction, Operation } from '../../surface/flow/flow-ir.ts';
import { codeBodiesOf, codeFlowsOf } from '../flow/function-code.ts';
import { hasCode } from './groups.ts';
import { witnessesConvertedIn, witnessesOf } from './summaries/dispatch.ts';

/** What a function's code calls (the banner). */
export interface CallsMade {
  readonly callees: readonly FunctionDeclaration[];
  /** Whether it also calls code it can't see. */
  readonly unseen: boolean;
  /** What it hands to code that may run it unseen (`handedOn`). */
  readonly handed: readonly FunctionDeclaration[];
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
    handed: handedOn(checker, flows),
  };
}

/** The functions `flows` hand to code that may run them unseen (the banner). */
export function handedOn(
  checker: CheckerContext,
  flows: readonly FlowFunction[],
): readonly FunctionDeclaration[] {
  const handed = flows.flatMap((flow) => [
    ...witnessesConvertedIn(checker, flow).map((each) => each.function),
    ...handedIn(checker, flow, false),
  ]);
  return [...new Set(handed)].filter(hasCode);
}

/** What `flow` hands on, a closure's code (`inClosure`) all it calls. */
function handedIn(
  checker: CheckerContext,
  flow: FlowFunction,
  inClosure: boolean,
): readonly FunctionDeclaration[] {
  return flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation) => handedBy(checker, operation, inClosure)),
  );
}

/** What `operation` hands on: a closure's code, a function named as a value, a call's witnesses. */
function handedBy(
  checker: CheckerContext,
  operation: Operation,
  inClosure: boolean,
): readonly FunctionDeclaration[] {
  if (operation.op === 'make' && operation.made.kind === 'closure') {
    return handedIn(checker, operation.made.function, true);
  }
  if (operation.op === 'make' && operation.made.kind === 'function') {
    return functionsOf(runsOf(checker, operation.made.call));
  }
  if (operation.op !== 'call') {
    return [];
  }
  const [own, ...witnesses] = callsMadeWith(operation.call);
  const called = inClosure && own !== undefined ? runsOf(checker, own) : [];
  return functionsOf([...witnesses, ...called]);
}

/** What calling `call` runs: its function, or a requirement's witnesses where known (dispatch.ts). */
function runsOf(checker: CheckerContext, call: ResolvedCall): readonly ResolvedCall[] {
  return call.kind === 'requirement' ? (witnessesOf(checker, call) ?? []) : [call];
}

/** The declared functions of `calls`. */
function functionsOf(calls: readonly ResolvedCall[]): readonly FunctionDeclaration[] {
  return calls.flatMap((each) => (each.kind === 'function' ? [each.function] : []));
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
