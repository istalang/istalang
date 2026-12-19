/**
 * The calls a function's code makes, as lifetimes reads them: the functions with code its body and
 * defaults call, witnesses included, and those of what they put into an `any`; and whether it also
 * calls code it can't see, a function value or a requirement no instance names a witness of yet.
 * One home for the edges and their incompleteness, so they never disagree: summaries read the
 * callees analyzed for callers among them (../lifetimes.ts), a future's transients every one
 * (type-facts/transients.ts).
 *
 * - **What code can't see may run** is only what some code hands it (`handedOn`, §16): a function
 *   named as a value, what a closure's code calls, and a witness a call instantiates its callee
 *   with or a conversion puts into an `any`, which generic code and `any` values call unseen. A
 *   requirement named as a value is one of those witnesses where none is known here.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { callsMadeWith, functionCallsWithin } from '../../../surface/calls/call-walks.ts';
import type { FunctionCall, ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import type { FlowFunction, Operation } from '../../../surface/flow/flow-ir.ts';
import { codeBodiesOf, codeFlowsOf, nestedFlowsOf } from '../../flow/function-code.ts';
import { type DispatchRules, witnessesConvertedBy, witnessesOf } from '../summaries/dispatch.ts';
import { hasCode } from './groups.ts';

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
  const converted = flows.flatMap((flow) => witnessesConvertedIn(checker, flow));
  const callees = new Set(
    [
      ...calls.flatMap(({ call }) => functionCallsWithin(call)),
      ...witnesses.flatMap((each) => each ?? []),
      ...converted,
    ].map((each) => each.function),
  );
  return {
    callees: [...callees].filter(hasCode),
    unseen:
      witnesses.includes(undefined) ||
      withNested(flows).some((flow) => operationsOf(flow).some(({ op }) => op === 'callValue')),
    handed: handedBy(checker, flows, converted),
  };
}

/** The functions `flows` hand to code that may run them unseen (the banner). */
export function handedOn(
  checker: CheckerContext,
  flows: readonly FlowFunction[],
): readonly FunctionDeclaration[] {
  return handedBy(
    checker,
    flows,
    flows.flatMap((flow) => witnessesConvertedIn(checker, flow)),
  );
}

/**
 * What `flows` hand on, `converted` the witnesses their conversions put into an `any`: each
 * function named as a value and each witness a call instantiates its callee with, at any depth,
 * and all a closure's code calls.
 */
function handedBy(
  checker: CheckerContext,
  flows: readonly FlowFunction[],
  converted: readonly FunctionCall[],
): readonly FunctionDeclaration[] {
  const named = withNested(flows)
    .flatMap(operationsOf)
    .flatMap((operation) => {
      if (operation.op === 'make' && operation.made.kind === 'function') {
        return runsOf(checker, operation.made.call);
      }
      return operation.op === 'call' ? callsMadeWith(operation.call).slice(1) : [];
    });
  const closures = flows
    .flatMap(nestedFlowsOf)
    .flatMap(operationsOf)
    .flatMap((operation) => (operation.op === 'call' ? runsOf(checker, operation.call) : []));
  return [...new Set(functionsOf([...converted, ...named, ...closures]))].filter(hasCode);
}

/** What calling `call` runs: its function, or a requirement's witnesses where known (dispatch.ts). */
function runsOf(checker: CheckerContext, call: ResolvedCall): readonly ResolvedCall[] {
  return call.kind === 'requirement' ? (witnessesOf(checker, call) ?? []) : [call];
}

/** The declared functions of `calls`. */
function functionsOf(calls: readonly ResolvedCall[]): readonly FunctionDeclaration[] {
  return calls.flatMap((each) => (each.kind === 'function' ? [each.function] : []));
}

/** `flows` and the closures' flows they make, at any depth. */
function withNested(flows: readonly FlowFunction[]): readonly FlowFunction[] {
  return flows.flatMap((flow) => [flow, ...nestedFlowsOf(flow)]);
}

function operationsOf(flow: FlowFunction): readonly Operation[] {
  return flow.blocks.flatMap(({ operations }) => operations);
}

/** The witnesses `flow`'s copies put into an `any`, its nested functions' among them. */
function witnessesConvertedIn(rules: DispatchRules, flow: FlowFunction): readonly FunctionCall[] {
  return [flow, ...nestedFlowsOf(flow)].flatMap((each) =>
    each.blocks.flatMap(({ operations }) =>
      operations.flatMap((operation) => witnessesConvertedBy(rules, each, operation)),
    ),
  );
}
