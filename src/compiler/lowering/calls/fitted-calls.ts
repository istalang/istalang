/**
 * A call through a requirement to its witness, which meets it as a function value fits its type
 * (proposal 22, Rule 1; §6.4): what the call passes is of the requirement's parameter types, each
 * fitted here into what the witness takes, and what the witness gives into what the call gives
 * (`fittedResult`), as the checker fits the two; an identity where they are one type. A `&` never
 * converts, nor does a rest parameter, which the checker takes exactly. A trait's dispatch entry
 * converts the result apart (synthesized/trait-objects.ts), since it awaits between its call and
 * the conversion.
 */

import type { Argument } from '../../../definition/instructions/calls.ts';
import type { Register } from '../../../definition/operands.ts';
import type { Type } from '../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';
import { fittedIn, fittedResult } from '../functions/fits/index.ts';
import { calledParameters, resultOfCall } from './closed-calls.ts';
import { emitFunctionCall, type FunctionCallToEmit } from './emit-call.ts';

/**
 * Writes `toEmit`, a witness's call, each argument passed as the type `passedAs` gives it by
 * number fitted into the parameter that takes it, giving what the witness gives.
 */
export function emitWitnessCall(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  passedAs: readonly (Type | undefined)[],
): Register {
  const { span, call } = toEmit;
  const taken = calledParameters(context, call);
  const arguments_ = [...toEmit.arguments];
  const converted: Register[] = [];
  for (const [parameter, source] of call.binding.entries()) {
    const to = taken[parameter];
    if (source.kind === 'argument' && to !== undefined && !to.reference) {
      const passed = { argument: arguments_[source.index], type: passedAs[source.index] };
      const fitted = fittedArgument(context, passed, to.type, span);
      if (fitted !== undefined) {
        arguments_[source.index] = fitted;
        converted.push(fitted);
      }
    }
  }
  const given = emitFunctionCall(context, { ...toEmit, arguments: arguments_ });
  context.code.letGo(converted, span);
  return given;
}

/** `emitWitnessCall`, what the witness gives made `wanted`, what the call through it gives. */
export function emitWitnessCallInto(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  { passedAs, wanted }: { readonly passedAs: readonly (Type | undefined)[]; readonly wanted: Type },
): Register {
  const register = emitWitnessCall(context, toEmit, passedAs);
  const gives = resultOfCall(context, toEmit.call);
  return fittedResult(context, { register, type: gives }, wanted, toEmit.span);
}

/**
 * `passed`, an argument of the type given, fitted into `to`: the register converted, none where
 * it needs no converting or is a place, which never converts.
 */
function fittedArgument(
  context: CodeContext,
  passed: { readonly argument: Register | Argument | undefined; readonly type: Type | undefined },
  to: Type,
  span: AnchoredSpan,
): Register | undefined {
  const { argument, type } = passed;
  const register =
    typeof argument === 'number' || argument?.kind !== 'value' ? argument : argument.register;
  if (typeof register !== 'number' || type === undefined) {
    return undefined;
  }
  const fitted = fittedIn(context, { register, type }, to, span);
  return fitted === register ? undefined : fitted;
}
