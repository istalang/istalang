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
 * future of `Never` (Rule 14.6), and a function's mark and sendability, its result's too, which no
 * function value's layout holds (Rule 14.1).
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { withoutDifferences } from '../algebra/layout.ts';
import { equivalent, isBelow } from '../algebra/questions.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { reducesOnceKnown } from '../parts/knowing.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { budgetReadingOf, mustHold } from '../type/answers.ts';
import { argumentVariances } from '../type/form-variance.ts';
import type { Futures } from '../type/functions/futures.ts';
import type { Type } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';
import { typeChildren } from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { matchFunctionParts } from './fit/paired-parts.ts';

/** What fitting a value as it is reads of the program. */
export type AsIsRules = TypeRules & Pick<Futures, 'awaitedOf'>;

/** Whether a value of `found` fits `expected` as it is (the banner). */
export function fitsAsIs(found: Type, expected: Type, rules: AsIsRules): boolean {
  return laidOutAlike(found, expected, rules) && isValueOf(found, expected, rules);
}

/**
 * Whether a value of `found` is a value of `expected` as it is, with no conversion making another
 * value, whatever its layout there: the algebra's below. Where an instantiation decides a layout,
 * it is all a value is fitted by (Rule 6): a `U & Int` is a value of `Int`, an `Int` never of
 * `(Int,)`.
 */
export function isValueOf(found: Type, expected: Type, rules: AsIsRules): boolean {
  return (
    explained(found, expected) || mustHold(isBelow(found, expected, rules), budgetReadingOf(rules))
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
    (laidOutAlike(found, expected, rules) &&
      mustHold(equivalent(found, expected, rules), budgetReadingOf(rules)))
  );
}

/** Whether either side is the error type, a mistake reported already, which fits either way. */
function explained(found: Type, expected: Type): boolean {
  return found.kind === 'error' || expected.kind === 'error';
}

/**
 * Whether a value of `found` keeps its layout where `expected` is (the banner); where either's
 * layout an instantiation decides, only the very type does.
 */
function laidOutAlike(found: Type, expected: Type, rules: AsIsRules): boolean {
  if (explained(found, expected) || isPrimitive(found, 'Never')) {
    return true;
  }
  if (!(layoutDecided(found) && layoutDecided(expected))) {
    return sameNormalForm(found, expected);
  }
  const value = withoutDifferences(found, rules);
  const place = withoutDifferences(expected, rules);
  return (
    sameNormalForm(value, place) ||
    neverFutureInto(value, place, rules) ||
    (value.kind === 'function' &&
      place.kind === 'function' &&
      matchFunctionParts(
        place,
        value,
        ({ role, first, second }) =>
          role === 'mark' ||
          role === 'send' ||
          (role === 'result' ? resultAlike(second, first, rules) : sameNormalForm(first, second)),
        'bindPack',
      ) === 'aligned')
  );
}

/**
 * Whether `source` and `target` are instances of one declaration that differ only where a future's
 * value is `Never` in `source` (../type/form-variance.ts `futureValue`): a future that never gives a
 * value is laid out as one of every value of its kind (Rule 14.6).
 */
function neverFutureInto(source: Type, target: Type, rules: AsIsRules): boolean {
  if (source.kind !== 'nominal' || target.kind !== 'nominal' || source.entity !== target.entity) {
    return false;
  }
  const variances = argumentVariances(source, rules);
  return source.arguments.every((argument, index) => {
    const other = target.arguments[index];
    return (
      other !== undefined &&
      (sameNormalForm(argument, other) ||
        (variances[index]?.kind === 'futureValue' && isPrimitive(argument, 'Never')))
    );
  });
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

/**
 * Whether every instantiation lays `type` out as its differences dropped say: not where a meet, a
 * difference or a computed type holds a type not known yet, which an instantiation reduces to a
 * type laid out its own way, so `T - None` is laid out as `Int` at `T = Int?`, not as `T` is, and
 * `S[K]` as `Int` or `String`.
 */
export function layoutDecided(type: Type): boolean {
  if (openKeysIn(type).length === 0) {
    return true;
  }
  if (reducesOnceKnown(type)) {
    return false;
  }
  return memo(decidedLayouts, type, () => typeChildren(type).every(layoutDecided));
}

/** Whether each type's layout is decided already (`layoutDecided`). */
const decidedLayouts = new WeakMap<Type, boolean>();
