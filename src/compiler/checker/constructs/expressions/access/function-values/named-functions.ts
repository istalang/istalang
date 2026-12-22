/**
 * Functions named as values (§6.4): which of the functions a name means (naming.ts) it is, chosen
 * by the function type expected, as a call passing that type's parameters would choose it
 * (../../../../resolution/choosing/choice.ts). Nothing here records or reports, so
 * checking a function value (constructs/expressions/access/function-values/function-values.ts) and
 * judging one a call is passed (constructs/expressions/postponed.ts) choose it alike.
 *
 * - The expected function type chooses among the functions named, and infers a generic one's type
 *   arguments from its parameters and its result (§8.1). A shorter function type leaves trailing
 *   parameters to their defaults, which the value computes at each call (§6.1), and a rest
 *   parameter is one array (binding/binding.ts). A top-level name also finds what
 *   argument-dependent lookup does from those types (§13.1).
 * - Type arguments written after the name (`parse<Int>`, `Result.Ok<Int, String>`) are taken as a
 *   call takes them (§8.1): they choose among the functions as the call's would, by their count,
 *   and fix the type parameters they give, the expected type inferring the rest.
 * - With no expected function type, only a lone function can be named, non-generic or given type
 *   arguments that suit it alone; any other name needs one (§6.4), which a call it is passed to
 *   gives (`functionsAccepted`). A lone one whose parameters don't take the expected type's is its
 *   own function all the same, so the type it is expected as reports the mismatch, as for any
 *   value.
 * - A function value's parameters take exactly the expected type's, with none of a call's
 *   conversions (§6.4): a value of `fn(Int?)` is no `fn(Int)`.
 * - A function's type as a value gives what its call gives, an async one's the future (§6.4).
 */

import { declaredFunctionName } from '../../../../../syntax/declarations/field-defaults.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { readingOf } from '../../../../contexts/body/pass-records.ts';
import { searchSite, type UseSite } from '../../../../contexts/use-site.ts';
import { markMaking } from '../../../../resolution/applying/call-marks.ts';
import type { CallArgument } from '../../../../resolution/choosing/binding/call-arguments.ts';
import { callMade } from '../../../../resolution/choosing/calls-made.ts';
import type { Candidate } from '../../../../resolution/choosing/candidates.ts';
import { type Application, chooseAsValue } from '../../../../resolution/choosing/choice.ts';
import { functionValueType } from '../../../../resolution/choosing/function-values.ts';
import type { ChosenInstantiation } from '../../../../resolution/chosen-instantiation.ts';
import { instantiate } from '../../../../resolution/conformance/conformance.ts';
import { expectedFunction } from '../../../../types/fitting/expected/index.ts';
import type { Admits } from '../../../../types/fitting/expected/member-taken.ts';
import { substitute } from '../../../../types/parts/substitution.ts';
import { openKeysIn } from '../../../../types/parts/type-parts.ts';
import { resolvedInto } from '../../../../types/type/functions/futures.ts';
import type { FunctionType, Type } from '../../../../types/type/index.ts';
import { openKeyType } from '../../../../types/type/index.ts';
import type { NamedFunctions } from './naming.ts';
import { ownChoice } from './own-choice.ts';

/** Which parts of an expected type a call is still finding, as choosing asks them (§8.1). */
type OpenParts = (part: Type) => boolean;

/** Every part mentioning a variable, as one read outside a call's choosing sees them. */
const anyOpen: OpenParts = () => true;

/** Whether `type` mentions a part `isOpen` says a call is still finding. */
function mentionsOpen(type: Type, isOpen: OpenParts = anyOpen): boolean {
  return openKeysIn(type).some((parameter) => isOpen(openKeyType(parameter)));
}

/**
 * Whether a call is still finding `shape`'s parameters, which then choose nothing: one of them is
 * open, or it ends in a pack, whose count is known only once a function is chosen (§8.1).
 */
export function findsParameters(shape: FunctionType, isOpen: OpenParts = anyOpen): boolean {
  return (
    shape.pack !== undefined || shape.parameters.some(({ type }) => mentionsOpen(type, isOpen))
  );
}

/**
 * The function `named` means where a value of `shape` is expected while what it gives is still
 * open (constructs/expressions/postponed.ts): chosen by `shape`'s parameters, which are settled,
 * or, where `shape` ends in a pack, which gives no parameters to choose by, its lone function whole
 * (`loneFunction`), defaults included, so `fn(Int, Int = 3)` passed for a `Fn<A, R>` makes `A`
 * `(Int, Int)`; with its type parameters left the variables of its inference, those at the top of
 * its result standing there as a call's do, and its type as a value in them. Undefined when none
 * takes the parameters. It records and reports nothing.
 */
export function openedValue(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType,
): { readonly application: Application; readonly type: FunctionType } | undefined {
  const application =
    shape.pack === undefined
      ? chosenFor(context, named, shape)
      : loneFunction(context, named, named.candidates(shape));
  if (application === undefined) {
    return undefined;
  }
  const { inference, signature } = application;
  inference.expect(signature.result(), undefined);
  const placed = (declared: Type) => inference.open(declared);
  const reading = readingOf(context.provisional);
  return {
    application,
    type: functionValueType(application, placed, { mark: placed(signature.mark()), reading }),
  };
}

/**
 * The function `named` means taking `shape`'s parameters, else the lone one of those it may mean
 * (`meantFunctions`), whatever its parameters are.
 */
export function chosenValue(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType | undefined,
): Application | undefined {
  const chosen = shape === undefined ? undefined : chosenFor(context, named, shape);
  return chosen ?? loneFunction(context, named, meantFunctions(context, named, shape), shape);
}

/**
 * The functions `named` may mean where `shape` is expected: of several, those taking its count of
 * parameters (`takingCount`) whose value, instantiated, gives what a known result expects (§6.4,
 * chosen "by what they give of its result"), so `mk(conv)` for `fn mk<P>(run: fn(P) -> Int)` is
 * the `conv` giving an `Int`; a lone one, it whatever it fits, so the type expected reports it.
 */
export function meantFunctions(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType | undefined,
): readonly Candidate[] {
  const candidates = named.candidates(shape);
  if (shape === undefined || candidates.length < 2) {
    return candidates;
  }
  const counted = takingCount(context, named, shape);
  if (mentionsOpen(shape.result)) {
    return counted;
  }
  return counted.filter((candidate) => {
    const choice = chosenByCount(context, named, candidate, shape);
    const value =
      choice.kind === 'chosen' ? valueGiving(context, choice.application, shape) : undefined;
    return value !== undefined && context.checker.fitOf(value.result, shape.result) !== undefined;
  });
}

/** `application`'s value where `shape` is expected, its result expected as `shape`'s; probed only. */
function valueGiving(
  context: BodyContext,
  application: Application,
  shape: FunctionType,
): FunctionType | undefined {
  return instantiatedValue(context, application, searchSite(context.checker), shape.result)?.type;
}

/** A function named as a value, instantiated, and its type as one. */
export interface MadeValue {
  readonly instantiation: ChosenInstantiation;
  readonly type: FunctionType;
}

/**
 * `application` instantiated at `site`, its result expected to be `result`, with its type as a
 * value; undefined when it can't be, which `site` reports. A function giving no future is expected
 * to give the value of a future `result` is, which its value is made (§6.4).
 */
export function instantiatedValue(
  context: BodyContext,
  application: Application,
  site: UseSite,
  result: Type | undefined,
): MadeValue | undefined {
  const gives = application.signature.result();
  const resolved =
    result === undefined ? undefined : resolvedInto(gives, result, context.checker.fitting);
  application.inference.expect(gives, resolved ?? result);
  return madeValue(context, application, site);
}

/**
 * `application` instantiated at `site` as its inference settled, with its type as a value;
 * undefined when it can't be, which `site` reports. The value makes the call when called, so its
 * mark allows what the call relies on (Rule 3), its constraints' witnesses among it.
 */
export function madeValue(
  context: BodyContext,
  application: Application,
  site: UseSite,
): MadeValue | undefined {
  const { checker } = context;
  const instantiation = instantiate(site, application);
  if (instantiation === undefined) {
    return undefined;
  }
  const placed = (declared: Type) =>
    substitute(declared, instantiation.substitution, checker.typeRules);
  const call = callMade(application, instantiation);
  const holder = `'${declaredFunctionName(call.function)}'`;
  const mark = markMaking(
    checker,
    { call, holder, report: site.report },
    placed(application.signature.mark()),
  );
  if (checker.declaredContextOf(call.function) !== undefined) {
    context.provisional?.value(call.function);
  }
  const reading = readingOf(context.provisional);
  return { instantiation, type: functionValueType(application, placed, { mark, reading }) };
}

/**
 * For functions named as an argument, the function types they can be passed as, so the call
 * decides which (§8.1): those whose parameters choose one that, instantiated, fits the type, or,
 * while the call is still finding a parameter's type, those whose count one takes. Undefined for a
 * lone function of one type of its own (`hasOwnType`); a lone one with defaults or a rest fits the
 * types leaving them out too (§6.4), and one whose written type arguments leave a defaulted type
 * parameter open takes it from the type it is passed as (§8.1), so the call decides it, and one
 * nothing gives the parameters of is its whole function (constructs/expressions/postponed.ts).
 */
export function functionsAccepted(context: BodyContext, named: NamedFunctions): Admits | undefined {
  const lone = loneFunction(context, named, named.candidates(undefined));
  if (lone !== undefined && hasOwnType(lone)) {
    return undefined;
  }
  return (expected, isOpen) => {
    const shape = expectedFunction(expected);
    if (shape === undefined) {
      return false;
    }
    return findsParameters(shape, isOpen)
      ? takingCount(context, named, shape).length > 0
      : takesValue(context, named, shape, isOpen);
  };
}

/**
 * Whether one of the functions `named` means takes `shape`'s parameters, all known, and, where what
 * it gives is known whole, gives a value that fits it; what is still open of it the scope decides.
 */
function takesValue(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType,
  isOpen: OpenParts,
): boolean {
  const application = chosenFor(context, named, shape);
  if (application === undefined || mentionsOpen(shape.result, isOpen)) {
    return application !== undefined;
  }
  const value = valueGiving(context, application, shape);
  return value !== undefined && context.checker.fitOf(value, shape) !== undefined;
}

/**
 * Whether `application`, of a lone function, is one function type of its own: none of its
 * parameters may be left out, its `__context` being none of them, nor any of its type parameters
 * still be open.
 */
function hasOwnType({ signature, inference }: Application): boolean {
  return (
    signature.parameters.every((slot) => !slot.hasDefault && slot.rest === undefined) &&
    signature.typeParameters.every((parameter) => inference.boundOf(parameter) !== undefined)
  );
}

/**
 * The functions `named` means that take as many parameters as `shape`, each as a call would take
 * them; every one for a shape ending in a pack.
 */
function takingCount(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType,
): readonly Candidate[] {
  const candidates = named.candidates(shape);
  if (shape.pack !== undefined) {
    return candidates;
  }
  return candidates.filter(
    (candidate) => chosenByCount(context, named, candidate, shape).kind !== 'none',
  );
}

/**
 * `candidate` chosen by `shape`'s count of parameters alone, each taken as a call would take it,
 * its types decided by the instantiation and its defaults left out (§6.4).
 */
function chosenByCount(
  context: BodyContext,
  named: NamedFunctions,
  candidate: Candidate,
  shape: FunctionType,
): ReturnType<typeof chooseAsValue> {
  return chooseAsValue(context.checker, [candidate], argumentsOf(shape, false), named);
}

/**
 * The application of the one function of `candidates`: its one candidate, when that isn't generic;
 * or, given type arguments, the one candidate they suit, as they would a call's (§8.1). Where
 * `shape`, ending in no pack, says how many parameters it is passed, it takes that many, its defaults
 * left out (§6.4), so `conv(p: Params, extra: Int = 0)` passed for an `fn(P)` takes one; else, or
 * where it can't, its parameters whole, so the type expected reports it.
 */
function loneFunction(
  context: BodyContext,
  named: NamedFunctions,
  candidates: readonly Candidate[],
  shape?: FunctionType,
): Application | undefined {
  if (named.written === undefined && candidates.length > 1) {
    return undefined;
  }
  const counting = shape !== undefined && shape.pack === undefined ? shape : undefined;
  const [only, ...others] = candidates.flatMap((candidate) => {
    const byCount =
      counting === undefined ? undefined : chosenByCount(context, named, candidate, counting);
    const choice = byCount?.kind === 'chosen' ? byCount : ownChoice(context, candidate, named);
    return choice.kind === 'chosen' ? [choice.application] : [];
  });
  return others.length === 0 ? only : undefined;
}

/**
 * The function `named` means that takes `shape`'s parameters, as a call passing them would choose
 * it; none for a shape ending in a pack, whose parameters are known only once a function is chosen
 * (§8.1). A parameter bounds a type parameter from below, as an argument does, so the shape's
 * result can still choose it (§8.1 rule 2, `instantiatedValue`): `mk<T>(x: T?) -> Box<T>` as a
 * `fn(String?) -> Box<String?>` is `mk<String?>`, where taking `String?` exactly would fix `T` to
 * `String`.
 */
function chosenFor(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType,
): Application | undefined {
  if (shape.pack !== undefined) {
    return undefined;
  }
  const candidates = named.candidates(shape);
  const choice = chooseAsValue(context.checker, candidates, argumentsOf(shape, true), named);
  return choice.kind === 'chosen' ? choice.application : undefined;
}

/**
 * `shape`'s parameters as the arguments a call would pass them: with their types where they are
 * `typed`, else as arguments whose types the instantiation decides, counting them alone.
 */
function argumentsOf(shape: FunctionType, typed: boolean): readonly CallArgument[] {
  return shape.parameters.map((slot) => ({
    type: typed ? slot.type : undefined,
    passing: slot.passing.kind,
  }));
}
