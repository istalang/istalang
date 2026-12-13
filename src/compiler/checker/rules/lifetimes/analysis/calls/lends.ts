/**
 * What a function does with the places its `&` parameters refer to (proposal 25B, rule 7), summed
 * up at the `nodes` grain for its callers' lends (rules/lends/):
 *
 * - **Passed on to an async call** (`lendsToAsync`): a `&` parameter passed by `&`, at any path, to
 *   a call giving a future, or to a callee's `&` parameter that is. A caller lending it an element
 *   or a handle's value is the error: the async call may run past the lend.
 * - **Lent to a call of a function input** (`lendsToCalls`): a `&` parameter's place, through an
 *   element or a handle, passed by `&` to a call of a function it was given, or to a callee lending
 *   its own to the function input this one passes it. The caller, knowing the function passed,
 *   checks it against the place.
 *
 * Both are read off the call's arguments: a `&` parameter is storage, no value whose nodes move.
 */

import type { Argument, OperationOf, Place } from '../../../../surface/flow/flow-ir.ts';
import { isLentPlace, parameterFilledBy } from '../../../flow/passed-places.ts';
import { exactInputKey, type Input } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import { lentToCallKey } from '../../summaries/summary-items.ts';
import type { At } from '../state/bindings.ts';

type Call = OperationOf<'call'> | OperationOf<'callValue'>;

/** What a call runs, as far as its lends go: its callee's summary, or the function input it calls. */
export interface LendingCallee {
  readonly summary?: Summary | undefined;
  readonly invoked?: Input | undefined;
}

/** Notes what `call` does with the places of this function's `&` parameters (the banner). */
export function noteLends(at: At, call: Call, callee: LendingCallee): void {
  const { analysis } = at;
  if (!(analysis.context.policy.sumsLends && analysis.recording)) {
    return;
  }
  const argumentFor = argumentsByParameter(call);
  const passed = (parameter: number) => {
    const argument = argumentFor(parameter);
    return argument?.kind === 'place' ? referenceOf(at, argument.place) : undefined;
  };
  const toAsync = new Set<number>(callee.summary?.lendsToAsync.flatMap(parameterIndex) ?? []);
  const givesFuture = analysis.context.givesFuture(analysis.nodes.flow.values[call.into]?.type);
  call.arguments.forEach((argument, index) => {
    const reference = argument.kind === 'place' ? referenceOf(at, argument.place) : undefined;
    if (reference === undefined || argument.kind !== 'place') {
      return;
    }
    const parameter = parameterFilledBy(call, index);
    if (givesFuture || (parameter !== undefined && toAsync.has(parameter))) {
      analysis.lendsToAsync.set(exactInputKey(reference), reference);
    }
    if (callee.invoked !== undefined && isLentPlace(argument.place)) {
      noteLent(at, reference, callee.invoked);
    }
  });
  for (const { place, call: function_ } of callee.summary?.lendsToCalls ?? []) {
    const reference = place.kind === 'parameter' ? passed(place.index) : undefined;
    const given = function_.kind === 'parameter' ? argumentFor(function_.index) : undefined;
    const invoked =
      given?.kind === 'value' ? analysis.functionInputOf(at.state, given.value) : undefined;
    if (reference !== undefined && invoked !== undefined) {
      noteLent(at, reference, invoked);
    }
  }
}

function noteLent(at: At, place: Input, call: Input): void {
  const item = { place, call };
  at.analysis.lendsToCalls.set(lentToCallKey(item), item);
}

/** The `&` parameter `place` is rooted at, as the input it is; undefined for any other root. */
function referenceOf({ analysis }: At, place: Place): Input | undefined {
  if (!analysis.references.has(place.root)) {
    return undefined;
  }
  return analysis.nodes.inputs.find(
    (slot) => slot.value === place.root && slot.input.kind === 'parameter',
  )?.input;
}

function parameterIndex(input: Input): readonly number[] {
  return input.kind === 'parameter' ? [input.index] : [];
}

/** The argument filling each parameter of `call`. */
function argumentsByParameter(call: Call): (parameter: number) => Argument | undefined {
  const byParameter = new Map<number, Argument>();
  call.arguments.forEach((argument, index) => {
    const parameter = parameterFilledBy(call, index);
    if (parameter !== undefined) {
      byParameter.set(parameter, argument);
    }
  });
  return (parameter) => byParameter.get(parameter);
}
