/**
 * The most specific of several candidates taking a call (§6.3), each rank breaking only the tie the
 * one before leaves: one whose parameter types, as the call instantiates them, all fit another's,
 * and not the reverse, as in C#, Kotlin and Java; then, among those the call instantiates alike,
 * the more specific as declared, as in C#, Kotlin and Swift. Ranking as declared asks the call
 * judge (binding/applicability.ts) of a call made of one candidate's declared parameter types, so
 * whatever decides whether a candidate takes a call decides it here too.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { fitOf } from '../../../types/fitting/fit/index.ts';
import type { Type } from '../../../types/type/index.ts';
import { type Given, type Taken, takenBy } from '../binding/applicability.ts';
import type { Takes } from '../binding/call-arguments.ts';
import { unsettledMisfit } from './tie-breaking.ts';

/** A candidate taking the call, ranked by how it takes it and what it declares. */
export interface Ranked extends Taken {
  readonly signature: Takes;
}

/** What ranking asks of the choice it ranks for. */
export interface Ranking {
  readonly checker: CheckerContext;
  readonly given: Given;
  /** Whether a candidate's found type arguments meet their bounds, as the choice judges them. */
  readonly meetsBounds: (ranked: Pick<Ranked, 'signature' | 'inference'>) => boolean;
}

/** Those of `tied` the most specific ranks keep; every one where none is more specific. */
export function mostSpecific<Each extends Ranked>(
  tied: readonly Each[],
  ranking: Ranking,
): readonly Each[] {
  const ranks = [isMoreSpecific, isMoreSpecificAsDeclared];
  return ranks.reduce<readonly Each[]>(
    (kept, beats) =>
      kept.length <= 1 ? kept : unbeaten(kept, (first, second) => beats(ranking, first, second)),
    tied,
  );
}

/**
 * Whether `first` is more specific than `second` for the call both take: `second`'s parameter
 * types, as each instantiates them, take `first`'s as values fit (types/fitting/fit/index.ts), and
 * not the reverse.
 */
function isMoreSpecific({ checker, given }: Ranking, first: Ranked, second: Ranked): boolean {
  // By what the arguments fit by, so a choice asked again ranks as it applies.
  const fitting = given.fitting ?? checker.fitting;
  const pairs = slotTypePairs(first, second).map(
    ([narrow, wide]) =>
      [first.inference.substituted(narrow), second.inference.substituted(wide)] as const,
  );
  return (
    pairs.length > 0 &&
    pairs.every(([narrow, wide]) => fitOf(narrow, wide, fitting) !== undefined) &&
    !pairs.every(([narrow, wide]) => fitOf(wide, narrow, fitting) !== undefined)
  );
}

/**
 * Whether `first` is more specific than `second` as declared, as C#, Kotlin and Swift rank generic
 * functions a call instantiates alike (§6.3): `second` takes a call of `first`'s parameter types,
 * and not the reverse, so `f<T>(x: T & Int)` beats `f<U>(x: U)`.
 */
function isMoreSpecificAsDeclared(ranking: Ranking, first: Ranked, second: Ranked): boolean {
  return takesAsDeclared(ranking, second, first) && !takesAsDeclared(ranking, first, second);
}

/**
 * Whether `wide` takes the call `given` with each argument of the type of the parameter it fills
 * in `narrow`, as declared, `narrow`'s type parameters held as written: judged as any call is
 * (`takenBy`), and as one of several taking it (`unsettledMisfit`, `meetsBounds`), so
 * `f<U>(a: U)` takes `f<T is Stringable>(a: T)`'s `T`, and not the reverse.
 */
function takesAsDeclared(
  { checker, given, meetsBounds }: Ranking,
  wide: Ranked,
  narrow: Ranked,
): boolean {
  const callArguments = given.callArguments.map((argument, index) => {
    const slot = narrow.slots.get(index);
    return slot === undefined
      ? argument
      : { ...argument, type: slot.type, literal: undefined, numeric: undefined };
  });
  const taken = takenBy(checker, wide.signature, {
    callArguments,
    endsInTrailing: given.endsInTrailing,
    written: undefined,
    binder: given.binder,
    fitting: given.fitting,
  });
  return (
    'inference' in taken &&
    unsettledMisfit(checker, taken, callArguments) === undefined &&
    meetsBounds({ signature: wide.signature, inference: taken.inference })
  );
}

/** The declared types of the parameters `first` and `second` fill with one argument, paired. */
function slotTypePairs(first: Ranked, second: Ranked): readonly (readonly [Type, Type])[] {
  return [...first.slots].flatMap(([index, slot]) => {
    const other = second.slots.get(index);
    return other === undefined ? [] : [[slot.type, other.type] as const];
  });
}

/** Those of `tied` no other `beats`; every one where each is beaten. */
function unbeaten<Each extends Ranked>(
  tied: readonly Each[],
  beats: (first: Each, second: Each) => boolean,
): readonly Each[] {
  const kept = tied.filter(
    (application) => !tied.some((other) => other !== application && beats(other, application)),
  );
  return kept.length > 0 ? kept : tied;
}
