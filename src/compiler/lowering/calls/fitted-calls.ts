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
import { resultConversion } from '../../checker/types/fitting/conversion-parts.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { arrayElement } from '../../checker/types/type/well-known.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';
import { closureOf, fittedIn, fittedResult, wrappedClosure } from '../functions/fits/index.ts';
import { argumentPassed } from '../functions/owned-parameters.ts';
import { entryParametersOf } from '../tables/entry-parameters.ts';
import { emitCall } from './call-instructions.ts';
import { calledParameters, resultOfCall } from './closed-calls.ts';
import {
  emitFunctionCall,
  emitWithBoundParameters,
  type FunctionCallToEmit,
  inCallOrder,
  isOmitted,
} from './emit-call.ts';

/**
 * Writes `toEmit`, a witness's call, each argument passed as the type `passedAs` gives it by
 * number fitted into the parameter that takes it, giving what the witness gives.
 */
export function emitWitnessCall(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  passedAs: readonly (Type | undefined)[],
): Register {
  return withFittedArguments(context, { toEmit, passedAs }, (fitted) =>
    emitFunctionCall(context, fitted),
  );
}

/**
 * `emitWitnessCall`, what the witness gives made `wanted`, what the call through it gives; a plain
 * value whose future is wanted is made by a wrapper (`emitResolvingCall`).
 */
export function emitWitnessCallInto(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  { passedAs, wanted }: { readonly passedAs: readonly (Type | undefined)[]; readonly wanted: Type },
): Register {
  const gives = resultOfCall(context, toEmit.call);
  if (resultConversion(context.checker, gives, wanted).kind === 'resolved') {
    return withFittedArguments(context, { toEmit, passedAs }, (fitted) =>
      emitResolvingCall(context, fitted, wanted),
    );
  }
  const register = emitWitnessCall(context, toEmit, passedAs);
  return fittedResult(context, { register, type: gives }, wanted, toEmit.span);
}

/**
 * What `write` gives, passed `toEmit` with each argument passed as the type `passedAs` gives it by
 * number fitted into the parameter that takes it; what was converted let go once written.
 */
function withFittedArguments(
  context: CodeContext,
  {
    toEmit,
    passedAs,
  }: { readonly toEmit: FunctionCallToEmit; readonly passedAs: readonly (Type | undefined)[] },
  write: (fitted: FunctionCallToEmit) => Register,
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
  const given = write({ ...toEmit, arguments: arguments_ });
  context.code.letGo(converted, span);
  return given;
}

/**
 * Writes `toEmit`, a call of a witness giving a plain value where the call through its requirement
 * gives `wanted`, a future of it (§6.4): only an async entry returning the value makes that future,
 * so the call runs as a value of the witness made async runs, a closure of the wrapping entry of
 * their pair (functions/fits/wrapping.ts) capturing the witness named as a value, so the two are
 * one mechanism. Each such call pays the wrapper, a closure and a frame more than a call of the
 * witness; rejected: a shared dispatch entry making the future, a second conversion mechanism whose
 * closed values `==` told apart from converted ones (§6.4). The value takes the parameters the call
 * passes (`closureTypeOf`, `filled`); those it leaves to their defaults are computed by the entry
 * it names (tables/tables.ts `callIndex`), the caller's key among them, as a function named as a
 * value never knows its caller.
 */
function emitResolvingCall(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  wanted: Type,
): Register {
  const { span, call } = toEmit;
  if (call.kind === 'dispatch') {
    return unreachable("A dispatch's own entry makes the future its call gives.");
  }
  const { checker, tables } = context;
  const from = checker.closureTypeOf(call, 'filled');
  const to = { ...from, result: wanted };
  return emitWithBoundParameters(context, { ...toEmit, caller: undefined }, (bounds) => {
    const parameters = inCallOrder(call.binding, bounds);
    const passed = parameters.filter((parameter) => !isOmitted(parameter));
    if (parameters.slice(passed.length).some((parameter) => !isOmitted(parameter))) {
      unreachable('A witness leaves out only parameters after those its requirement passes.');
    }
    const named = { entry: tables.callIndex(call), captures: [] };
    const witness = closureOf(context, named, tables.types.reference(from), span);
    const wrapped = wrappedClosure(context, witness, { from, to }, span);
    const taken = entryParametersOf(to);
    const handed = passed.map((bound, index) => {
      const argument: Argument =
        typeof bound === 'number' ? { kind: 'value', register: bound } : bound;
      return argumentPassed(context.code, { argument, passing: taken[index]?.passing }, span);
    });
    const callee = { kind: 'value', register: wrapped } as const;
    const given = emitCall(
      context,
      { span, callee, arguments: handed },
      tables.types.reference(wanted),
    );
    context.code.letGo([wrapped], span);
    return given;
  });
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
