/**
 * Function types (§6.4) and the packs they end in (§8.1): built by one constructor, compared by
 * one relation. The types themselves are type/index.ts's.
 *
 * - `functionType` is the only way a function type is built, written, inferred or substituted
 *   alike, so its pack is flattened wherever a tuple fills it: into parameters passed as the
 *   tuple's items are (`Fn<(&A, mut B), R>`), `Unit` into none.
 * - A function type is `Fn<Args, Result, Mark, Send>` (proposal 8, Rule 4), whatever spelling wrote
 *   it: its mark and sendability are type slots (function-qualifiers.ts).
 * - An async head is no part of the type (§6.4): `async fn(A) -> R` is `fn(A) -> Future<R>`,
 *   which a head's call gives (`headResult`), so the two spellings are one type, one key and one
 *   text, and a function returning a future is an async one wherever its type is all that's known.
 * - Which function types are below which is the algebra's (proposal 21, Rule 1), by the per-form
 *   variance table (../form-variance.ts). Fitting part by part and inference compare two function
 *   types' parameters and results through `matchFunctionParts` (../../fitting/fit/paired-parts.ts),
 *   a declared pack taking whatever parameters are left. Where a future is expected of a function,
 *   what it gives is futures.ts's.
 */

import { awaits, type FunctionQualifiers } from '../../../../syntax/tokens/words/qualifiers.ts';
import {
  type FunctionType,
  type ParameterSlot,
  standingTypeParameterOf,
  type Type,
  type TypeParameterType,
  type VariableType,
  type WrittenThrough,
} from '../index.ts';
import { errorType } from '../primitives.ts';
import { tupleElements, tuplePassings } from '../tuples.ts';
import { sendableSend } from './function-qualifiers.ts';
import { type FunctionRole, functionSlots } from './function-slots.ts';
import type { Futures } from './futures.ts';
import { plainValue, sharedWords } from './passing.ts';

/** What `functionType` builds a function type of; its pack may be any type bound to one. */
interface FunctionParts extends WrittenThrough {
  readonly send: Type;
  readonly mark: Type;
  readonly parameters: readonly ParameterSlot[];
  readonly pack?: Type | undefined;
  readonly result: Type;
}

/** A parameter a function named as a value takes, with what a rest one collects into. */
export interface NamedParameter {
  readonly type: Type;
  readonly passing: ParameterSlot['passing'];
  readonly rest?: RestSlot | undefined;
}

/**
 * The type of a function named as a value (§6.4): a closure that captures nothing, so sendable,
 * of its code's mark, taking `parameters`, a pack's rest last, and giving what its call gives. The
 * one rule a name checked as a value is typed by, which `typeof` reads through checking one
 * (`CheckerContext.namedValueType`).
 */
export function namedFunctionType({
  mark,
  parameters,
  result,
}: {
  readonly mark: Type;
  readonly parameters: readonly NamedParameter[];
  readonly result: Type;
}): FunctionType {
  const pack = parameters.find((parameter) => parameter.rest?.kind === 'pack');
  return functionType({
    send: sendableSend,
    mark,
    parameters: parameters
      .filter((parameter) => parameter !== pack)
      .map(({ type, passing }) => ({ type, passing })),
    pack: pack?.type,
    result,
  });
}

/**
 * The function type of `parts`, ending in its pack: a pack it keeps, a tuple it flattens into
 * parameters passed as its items are, `Unit` into none (§8.1); anything else was refused where it
 * was bound to a pack, so it leaves the error type.
 */
export function functionType({ pack, ...parts }: FunctionParts): FunctionType {
  return { kind: 'function', ...parts, ...packed(parts.parameters, pack) } as FunctionType;
}

/**
 * `type` rebuilt with each child replaced by `next`'s, called in `orderedSlots`' order with the
 * child's role, so a walk rebuilding from `typeChildren` takes its children back in theirs.
 */
export function functionTypeMapped(
  type: FunctionType,
  next: (role: FunctionRole, child: Type) => Type,
): FunctionType {
  const slots = functionSlots(type, next);
  const [mark = type.mark, send = type.send] = slots.qualifiers;
  return functionType({
    ...type,
    parameters: type.parameters.map((parameter, index) => ({
      ...parameter,
      type: slots.parameters[index] ?? parameter.type,
    })),
    pack: slots.pack,
    result: slots.result,
    mark,
    send,
  });
}

/** The parameters and pack of a function type taking `parameters`, then `pack`. */
function packed(
  parameters: readonly ParameterSlot[],
  pack: Type | undefined,
): Pick<FunctionType, 'parameters' | 'pack'> {
  if (pack === undefined || isPack(pack) || pack.kind === 'error') {
    return { parameters, pack };
  }
  const elements = tupleElements(pack);
  if (elements === undefined) {
    return { parameters, pack: errorType };
  }
  const passings = tuplePassings(pack);
  const flattened = elements.map((element, index) => ({
    type: element,
    passing: passings[index] ?? plainValue,
  }));
  return { parameters: [...parameters, ...flattened], pack: undefined };
}

/**
 * The function type `Fn<Args, Result, Mark, Send>` names (§6.4), given its arguments in that
 * order: `Args`, a tuple, gives its parameters, each passed as its item is (`&T`, `mut T`); a
 * pack, or anything else, ends it as `functionType` takes a pack.
 */
export function fnType([
  args = errorType,
  result = errorType,
  mark = errorType,
  send = errorType,
]: readonly Type[]): FunctionType {
  return functionType({ mark, send, parameters: [], pack: args, result });
}

/**
 * `met`, a function type rebuilt from a meet with `other` part by part, each by-value parameter
 * writing only the words both write (passing.ts): a function serving as both does no more than
 * either. Anything but a function type stays as it is.
 */
export function passingsMet<Met extends Type | undefined>(
  met: Met,
  other: FunctionType,
): Met | FunctionType {
  if (met?.kind !== 'function') {
    return met;
  }
  return functionType({
    ...met,
    parameters: met.parameters.map((slot, index) => {
      const passing = other.parameters[index]?.passing;
      return slot.passing.kind === 'value' && passing?.kind === 'value'
        ? { ...slot, passing: sharedWords([slot.passing, passing]) }
        : slot;
    }),
  });
}

/** A rest parameter: an array's (§6.1), whose arguments are its `item`s, or a pack's (§8.1). */
export type RestSlot = { readonly kind: 'array'; readonly item: Type } | { readonly kind: 'pack' };

/** The rest slot of a parameter or function type ending in a pack (§8.1). */
export const packRestSlot: RestSlot = { kind: 'pack' };

/**
 * Whether `type` is a pack, a type parameter standing for a tuple of types (§8.1), or a call's
 * variable inferring one.
 */
export function isPack(type: Type): type is TypeParameterType | VariableType {
  return standingTypeParameterOf(type)?.isPack === true;
}

/** Whether `type` can stand for a pack: a tuple, `Unit` (the empty tuple), or a pack (§8.1). */
export function fillsPack(type: Type): boolean {
  return type.kind === 'error' || isPack(type) || tupleElements(type) !== undefined;
}

/**
 * What calling a function of `head` and mark `mark` gives, where its body gives `value`: an async
 * head's call a future of it of that mark (§6.4), a plain one's the value.
 */
export function headResult(
  { futureOf }: Pick<Futures, 'futureOf'>,
  head: FunctionQualifiers,
  mark: Type | (() => Type),
  value: Type,
): Type {
  if (!awaits(head)) {
    return value;
  }
  return futureOf(value, typeof mark === 'function' ? mark() : mark);
}
