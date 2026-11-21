/**
 * A value fitting as it is (§4.1, proposal 21 design 4.2): every value of its type is a value of
 * the type expected (the algebra's `isBelow`), and it keeps its layout there, so fitting records no
 * conversion. Being below is a set question; keeping the layout is fitting's own, since lowering
 * lays a union out by member, an `any` type by witness and a part by its own type: an `Int` is
 * below `Int?` but goes into it as its member, and an `Array<Int>` is below `Array<Int?>` but
 * converts part by part (fit/index.ts).
 *
 * Two types lay out alike when they are one type once their differences are dropped (Rule 6:
 * `Int - 0` is laid out as `Int`), but for what no layout sees: `Never` and the error type, a
 * future of `Never` (Rule 14.6), and a function's mark and sendability, its result's too, which only
 * their orders decide (Rule 14.1).
 */

import { withoutDifferences } from '../algebra/index.ts';
import { equivalent, isBelow } from '../algebra/questions.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { isYes } from '../type/answers.ts';
import { type Futures, functionShapeFits } from '../type/function-types.ts';
import type { Type } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';
import type { TypeRules } from '../type/type-rules.ts';

/** What fitting a value as it is reads of the program. */
export type AsIsRules = TypeRules & Pick<Futures, 'awaitedOf'>;

/** Whether a value of `found` fits `expected` as it is (the banner). */
export function fitsAsIs(found: Type, expected: Type, rules: AsIsRules): boolean {
  return (
    explained(found, expected) ||
    isPrimitive(found, 'Never') ||
    (laidOutAlike(found, expected, rules) && isYes(isBelow(found, expected, rules)))
  );
}

/**
 * Whether a value of `found` stands where `expected` is invariantly (§8.1): as it is, and the very
 * set, so a `Shared<sendable fn()>` is no `Shared<fn()>`, whose holders could put a plain function
 * in it, and a `Slot<Never>` no `Slot<Int>`.
 */
export function standsAsIs(found: Type, expected: Type, rules: AsIsRules): boolean {
  return (
    explained(found, expected) ||
    (laidOutAlike(found, expected, rules) && isYes(equivalent(found, expected, rules)))
  );
}

/** Whether either side is the error type, a mistake reported already, which fits either way. */
function explained(found: Type, expected: Type): boolean {
  return found.kind === 'error' || expected.kind === 'error';
}

/** Whether a value of `found` keeps its layout where `expected` is (the banner). */
function laidOutAlike(found: Type, expected: Type, rules: AsIsRules): boolean {
  if (explained(found, expected) || isPrimitive(found, 'Never')) {
    return true;
  }
  const value = withoutDifferences(found, rules);
  const place = withoutDifferences(expected, rules);
  return (
    sameNormalForm(value, place) ||
    neverFutureInto(value, place, rules) ||
    (value.kind === 'function' &&
      place.kind === 'function' &&
      functionShapeFits(place, value, sameNormalForm, (declared, given) =>
        resultAlike(given, declared, rules),
      ))
  );
}

/**
 * Whether `source` is a future of `Never`, which never gives a value, and `target` a future of its
 * kind, which the kinds never leave (proposal 8, Rule 4).
 */
function neverFutureInto(
  source: Type,
  target: Type,
  { awaitedOf }: Pick<Futures, 'awaitedOf'>,
): boolean {
  const never = awaitedOf(source);
  const into = awaitedOf(target);
  return (
    never !== undefined &&
    into !== undefined &&
    isPrimitive(never.value, 'Never') &&
    sameNormalForm(never.mode, into.mode)
  );
}

/**
 * Whether a function's result `given` keeps its layout where `declared` is: as a value does, but for
 * one that is no future where a future is, which a function giving it goes into only made async
 * (fit/index.ts), `Never` too: its call never gives the future expected.
 */
function resultAlike(given: Type, declared: Type, rules: AsIsRules): boolean {
  const madeAsync =
    given.kind !== 'error' &&
    rules.awaitedOf(given)?.value === undefined &&
    rules.awaitedOf(declared)?.value !== undefined;
  return !madeAsync && laidOutAlike(given, declared, rules);
}
