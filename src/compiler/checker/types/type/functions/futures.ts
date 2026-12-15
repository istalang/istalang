/**
 * Futures (§6.4): what awaiting a value gives, the future of an async call, and how a result fits
 * where a future is expected. Where a future is expected of a function, the value it gives may go
 * into that future's (`resultFitOf`): a plain function's call then gives a future already resolved.
 * They sit apart from ../well-known.ts and function-types.ts, since a future reads both.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import { awaits, type FunctionQualifiers } from '../../../../syntax/tokens/words/qualifiers.ts';
import type { Checker } from '../../../check.ts';
import type { Type } from '../index.ts';
import { wellKnownArguments, wellKnownOf } from '../well-known.ts';

/** What awaiting a value gives (§15.2): the value it resumes with, and the kind of its wait. */
export interface AwaitedType {
  readonly value: Type;
  /** The kind of code it is awaited in (proposal 8, Rule 5): a `Persistence` member or variable. */
  readonly mode: Type;
}

/** What relating a function's result to a future needs of the program: the futures it has. */
export interface Futures {
  /** `Future<T, K>` of `value`, what calling an async function of kind `mode` gives (§6.4). */
  readonly futureOf: (value: Type, mode: Type) => Type;
  /** What awaiting a value of `type` gives; undefined where it can't be awaited. */
  readonly awaitedOf: (type: Type) => AwaitedType | undefined;
}

/**
 * How a function's result fits where another's is expected (§6.4): as a value, or, where a
 * future is expected, the `value` it gives into that future's (`into`), made a future already
 * resolved where it gives none (`resolved`), awaited from the one it gives (`awaited`).
 */
export type ResultFit =
  | { readonly kind: 'value' }
  | { readonly kind: 'resolved' | 'awaited'; readonly value: Type; readonly into: Type };

/**
 * How a function's result `given` fits where `expected` is, as `fits` fits values without leaving
 * anything behind when it doesn't (`ResultFit`): `Int` and `Future<Int>` where `Future<Int?>` is
 * expected. Undefined where it doesn't fit. A result that is no future goes into the value of a
 * future expected before it is tried as it is, which only `Never` or a variable could be: what
 * is inferred of the future's value is what it gives.
 */
export function resultFitOf(
  given: Type,
  expected: Type,
  fits: (given: Type, expected: Type) => boolean,
  futures: Pick<Futures, 'awaitedOf'>,
): ResultFit | undefined {
  const resolved = resolvedInto(given, expected, futures);
  if (resolved !== undefined && fits(given, resolved)) {
    return { kind: 'resolved', value: given, into: resolved };
  }
  if (fits(given, expected)) {
    return { kind: 'value' };
  }
  const into = futures.awaitedOf(expected);
  const awaited = futures.awaitedOf(given);
  return into !== undefined &&
    awaited !== undefined &&
    sameMode(awaited.mode, into.mode, fits) &&
    fits(awaited.value, into.value)
    ? { kind: 'awaited', value: awaited.value, into: into.value }
    : undefined;
}

/**
 * Whether futures of modes `given` and `expected` wait alike, as `fits` relates them both ways: the
 * kinds never meet (proposal 8, Rule 4), and a kind variable takes the kind it is related to.
 */
function sameMode(
  given: Type,
  expected: Type,
  fits: (given: Type, expected: Type) => boolean,
): boolean {
  return fits(given, expected) && fits(expected, given);
}

/**
 * The value of the future `expected` of a function's result, where what it gives, `given`, is no
 * future: what it goes into, made a future already resolved (§6.4). Undefined where `expected`
 * is no future, or `given` is one, so an async function's result is never made a future of one.
 */
export function resolvedInto(
  given: Type,
  expected: Type,
  futures: Pick<Futures, 'awaitedOf'>,
): Type | undefined {
  return futures.awaitedOf(given)?.value === undefined
    ? futures.awaitedOf(expected)?.value
    : undefined;
}

export function futureOf(checker: Pick<Checker, 'wellKnownType'>, value: Type, mode: Type): Type {
  return wellKnownOf(checker, wellKnown.future, [value, mode]);
}

/**
 * What awaiting a value of `type` gives when it is a future: a `Future<T, K>`'s `T`, awaited in kind
 * `K`; undefined for any other type. The one reading of a future's parts; what any awaitable gives is
 * read from its `onAwait` (`resolvedThrough`).
 */
export function awaitedOf(
  checker: Pick<Checker, 'wellKnownType'>,
  type: Type,
): AwaitedType | undefined {
  const [value, mode] = wellKnownArguments(checker, wellKnown.future, type) ?? [];
  return value === undefined || mode === undefined ? undefined : { value, mode };
}

/**
 * What a wait resolved through a resolver of `type` gives: a `Resolver<T, K>`'s `T`, waited for in
 * kind `K`; undefined for any other type. An awaitable's `onAwait` takes one, so it says what
 * awaiting the awaitable gives (proposal 8, Rule 5).
 */
export function resolvedThrough(
  checker: Pick<Checker, 'wellKnownType'>,
  type: Type,
): AwaitedType | undefined {
  const [value, mode] = wellKnownArguments(checker, wellKnown.resolver, type) ?? [];
  return value === undefined || mode === undefined ? undefined : { value, mode };
}

/** What a call giving `type` ends with: what awaiting it gives, or `type` itself. */
export function outcomeOf(checker: Pick<Checker, 'wellKnownType'>, type: Type): Type {
  return awaitedOf(checker, type)?.value ?? type;
}

/** The program's futures, as relating a function's result to one reads them. */
export function futuresOf(checker: Pick<Checker, 'wellKnownType'>): Futures {
  return {
    futureOf: (value, mode) => futureOf(checker, value, mode),
    awaitedOf: (type) => awaitedOf(checker, type),
  };
}

/**
 * What the body of a function of `qualifiers` whose call gives `given` produces: `given` itself,
 * or, for an async one, the value of the future it is.
 */
export function bodyValueOf(
  checker: Pick<Checker, 'wellKnownType'>,
  qualifiers: FunctionQualifiers,
  given: Type,
): Type {
  return awaits(qualifiers) ? (awaitedOf(checker, given)?.value ?? given) : given;
}
