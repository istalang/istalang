/** What a call is passed (§6.1, §7.3): the parameter each argument fills, and whether a place it is passed by `&` is lent, reaching through a slot its container or handle can move (proposal 25B, rule 7). The lend rule and the summaries of lends read both alike. */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { parameterOfArgument } from '../../surface/calls/call-bindings.ts';
import type { FlowFunction, OperationOf, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import type { Passing } from '../../types/type/functions/passing.ts';

/**
 * The parameter the argument at `index` of `call` fills: as checking bound it for a function's call,
 * in order for a function value's.
 */
export function parameterFilledBy(
  call: OperationOf<'call'> | OperationOf<'callValue'>,
  index: number,
): number | undefined {
  return call.op === 'callValue' ? index : parameterOfArgument(call.call.binding).get(index);
}

/** How a function's parameters take their arguments, as checking declared them. */
export type ParametersOf = (
  declaration: FunctionDeclaration,
) => readonly { readonly passing: Passing }[];

/**
 * How the parameter the argument at `index` of `call`, in `flow`, fills takes it: as `parametersOf`
 * says a function's does, as its type says a function value's does.
 */
export function argumentPassing(
  flow: FlowFunction,
  call: OperationOf<'call'> | OperationOf<'callValue'>,
  index: number,
  parametersOf: ParametersOf,
): Passing | undefined {
  const filled = parameterFilledBy(call, index);
  if (filled === undefined) {
    return undefined;
  }
  if (call.op === 'call') {
    return parametersOf(call.call.function)[filled]?.passing;
  }
  const callee = flow.values[call.callee]?.type;
  return callee?.kind === 'function' ? callee.parameters[filled]?.passing : undefined;
}

/**
 * Whether `place` reaches through an element or a handle's value: a slot its container or handle
 * can move or remove, which a call passed it by `&` is lent (proposal 25B, rule 7).
 */
export function isLentPlace(place: Place): boolean {
  return place.path.some(({ part }) => part.kind === 'element' || part.kind === 'behind');
}

/** What `call` passes for its parameter at `index`: the value, where it passes one. */
export function argumentFilling(
  call: OperationOf<'call'> | OperationOf<'callValue'>,
  index: number,
): ValueId | undefined {
  const position = call.arguments.findIndex((_, each) => parameterFilledBy(call, each) === index);
  const argument = call.arguments[position];
  return argument?.kind === 'value' ? argument.value : undefined;
}
