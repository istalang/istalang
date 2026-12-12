/**
 * A call through a requirement to its witness, which meets it as a function value fits its type
 * (proposal 22, Rule 1; §6.4): what the call passes is of the requirement's parameter types, each
 * fitted here into what the witness takes, and what the witness gives into what the call gives
 * (`fittedResult`), as the checker fits the two; an identity where they are one type. A `&` never
 * converts. An array rest parameter's items each fit its element, a spread the whole array; a
 * pack is a type parameter of both functions, bound exactly, so it never converts. A trait's
 * dispatch entry converts the result apart (synthesized/trait-objects.ts), since it awaits between
 * its call and the conversion.
 */

import type { Argument } from '../../../definition/instructions/calls.ts';
import type { Register } from '../../../definition/operands.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { SignatureParameter } from '../../checker/check.ts';
import type { Binding, RestItem } from '../../checker/surface/calls/call-bindings.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { arrayElement } from '../../checker/types/type/well-known.ts';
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
    const targets =
      to === undefined || to.passing.kind === 'reference'
        ? []
        : argumentTargets(context, source, to);
    for (const { index, type } of targets) {
      const passed = { argument: arguments_[index], type: passedAs[index] };
      const fitted = fittedArgument(context, passed, type, span);
      if (fitted !== undefined) {
        arguments_[index] = fitted;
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

/** An argument a call passes, by number, and the type the parameter taking it wants it as. */
interface ArgumentTarget {
  readonly index: number;
  readonly type: Type;
}

/**
 * The arguments `source` binds to the parameter `to`, each with the type it is fitted into: an
 * argument the parameter's, an array rest parameter's items as `restTargets` says, a pack's and a
 * default's none.
 */
function argumentTargets(
  context: CodeContext,
  source: Binding[number],
  to: SignatureParameter,
): readonly ArgumentTarget[] {
  switch (source.kind) {
    case 'argument':
      return [{ index: source.index, type: to.type }];
    case 'rest':
      return to.rest?.kind === 'pack' ? [] : restTargets(context, source.items, to.type);
    default:
      return [];
  }
}

/** The items an array `collecting` collects: each one its element, a spread the whole array. */
function restTargets(
  { checker }: CodeContext,
  items: readonly RestItem[],
  collecting: Type,
): readonly ArgumentTarget[] {
  const element =
    arrayElement(checker, collecting) ?? unreachable('An array collects a rest item.');
  return items.flatMap((item) =>
    item.kind === 'passed'
      ? [{ index: item.index, type: item.isSpread ? collecting : element }]
      : unreachable('An array collects no array of items.'),
  );
}
