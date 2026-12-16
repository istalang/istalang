/**
 * Fitting a value where a type is expected (§4.2, §5.2, §8.1, §8.2, §6.4, §4.5): the same type, a
 * value converted into an `any` type its type meets, a nominal struct's value into its equal
 * anonymous struct, a function made async where one of its parameters giving a future of its result
 * is expected, a one-element tuple and its element each where the other is expected, a literal
 * type's value as its base, or a value put into a union. These are the language's implicit
 * conversions.
 *
 * - A value goes into a union as the member of its own type, else as the one member it converts
 *   into by one of the conversions above; converting into several is no fit, which the caller
 *   reports as such (`intoSeveral`). A union goes into a union holding each of its members, or
 *   their literals' bases. `T?` is `T | None`, so `Int` fits `Int?` as its `Int` member, and an
 *   `Int?` fits an `Int?` exactly.
 * - A value is converted into an `any` type or an anonymous struct, made async, or converted
 *   between a one-element tuple and its element where that type itself is expected, or a member of
 *   the union expected is, so the conversion comes first and at most once, then the value goes into
 *   the union: an `Email` fits `any(Notifier)?`. An `any` type converts into another whose
 *   trait bounds are among its own. A nominal struct's value converts into the anonymous struct of
 *   its fields, as the program says (`Fitting.anonymousStructOf`); an anonymous struct never
 *   converts into a nominal struct. A recursive type's value is its body's, one type (§4.6), so it
 *   goes in and out as what it unfolds to.
 * - Into a difference, the conversion is chosen by its left side, which lays it out, and the one
 *   value it makes then holds none of what the difference takes out (Rule 6): `(0,)` never goes
 *   into `Int - 0`, its element being `0`. A meet or a difference over a type not known yet
 *   converts nothing: a value given for one bounds the type as one given for it does (§4.2), and
 *   goes in once an instantiation decides it.
 * - Where none of those fits, a value whose type is built of others converts part by part, each
 *   part as the variance of what holds it allows (§8.1, parts.ts): an `Array<fn()>` is an
 *   `Array<async fn()>`, and an `Array<Int>` an `Array<Int?>`; so does a union whose members each
 *   fit, one by its parts. A part converts as any value does, but for the conversion between a
 *   one-element tuple and its element, which stays at the top (§4.5).
 * - A member written with a type parameter is tried after the members without one, so inference
 *   binds it only to what the others don't take (§8.1): `T?` given an `Int?` binds `T` to `Int`.
 * - Whether a type meets a trait bound is the program's to say (`Fitting`).
 * - A member parameter's value (`T in U`, §8.1) fits where its own type doesn't as a value of `U`
 *   does: it is one member of `U`, which each instantiation makes concrete.
 * - Why a value doesn't fit is worded once for every place that reports it, a value's own check and
 *   a call's argument alike (`misfitOf`): it converts into several members of the union expected,
 *   which makes no fit rather than a guess, or it doesn't fit at all.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { concerning } from '../../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { holdsNoValue } from '../../algebra/questions.ts';
import { unionStoodFor } from '../../conditions/reading/open-bounds.ts';
import { hasMember, sameTraitBound } from '../../identity/identity.ts';
import { UnfoldingPairs } from '../../identity/unfolding-pairs.ts';
import { literalOrBase } from '../../parts/literal-types.ts';
import { unaliased } from '../../parts/spellings.ts';
import type { PackagesOf } from '../../text/shared-names.ts';
import { typeTextsTogether } from '../../text/type-text.ts';
import { type Answer, budgetReadingOf, mustHold } from '../../type/answers.ts';
import { isOpaque, unfolded } from '../../type/computed-types.ts';
import type { StructuralProjection } from '../../type/fields/field-projections.ts';
import { argumentVariance } from '../../type/form-variance.ts';
import type { Futures } from '../../type/functions/futures.ts';
import type { AnyType, TraitBound, Type, UnionType } from '../../type/index.ts';
import { membersOf } from '../../type/index.ts';
import { isPrimitive } from '../../type/primitives.ts';
import type { Trait } from '../../type/traits/trait.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { fitsAsIs, isValueOf, layoutDecided, standsAsIs } from '../as-is.ts';
import type { MetInstantiation, ProposedInstantiation } from '../met-instantiation.ts';
import type { TypedProducer } from '../producer.ts';
import { numericEvidence } from '../producer.ts';
import { entersAny } from './conversions/any-entry.ts';
import { type Conversion, convertedInto } from './conversions/conversion.ts';
import type { Advise } from './literal-advice.ts';
import { numericMisfit } from './numeric/diagnostics.ts';
import { type NumericRules, numericFit } from './numeric/index.ts';
import { pairedTraitBound } from './paired-parts.ts';
import { type PartsRelation, pairsFit } from './parts.ts';
import { intoSeveral, membersConverted, unionFit } from './union-fit.ts';
import { widerStructMisfit } from './wider-structs.ts';

/**
 * How a value fits: converted first, then, where `into` is given, put into that union, as its
 * `member` the converted value is a value of, or member by member from the union it is. A fit says
 * so in the types of the body that recorded it; an instantiation of a generic body fits its own
 * types again, keeping the member (surface/body/checked-fit.ts `FitStep`).
 */
export interface Fit {
  readonly conversion: Conversion;
  readonly into?: IntoUnion | undefined;
}

/** A value put into `union`: as its `member`, or, without one, member by member from a union. */
interface IntoUnion {
  readonly union: UnionType | AnyType;
  readonly member?: Type | undefined;
}

/** The fit of a value that has the expected type. */
const exactFit: Fit = { conversion: { kind: 'none' } };

/**
 * What fitting needs of the program: the rules types are built by (../../type/type-rules.ts), the
 * instantiations a type meets an `any` type's trait bounds by, the anonymous struct a nominal
 * struct's value converts into, if any (§5.2), and the futures an async function's call gives
 * (§6.4).
 */
export interface Fitting extends TypeRules, Futures, NumericRules {
  readonly anonymousStructOf: StructuralProjection;
  /**
   * The instantiation of `traitBound`'s trait `found` meets in its place, through the trait's
   * variance (§8.2), the program's one answer per type and trait bound.
   */
  readonly metInstantiation: (found: Type, traitBound: TraitBound) => MetInstantiation;
  /**
   * The instantiations of `trait` a value of `found` may meet, each of its parameters found, none
   * sought (§8.2): what inference relates a value through where an `any` type is expected, those
   * of a type holding variables judged once they are known.
   */
  readonly proposedInstantiations: (found: Type, trait: Trait) => readonly ProposedInstantiation[];
  /** The package each module's copy is a copy of, which a misfit's message names (§13.2). */
  readonly packageOf: PackagesOf;
}

/**
 * How `matchConversion` compares leaf types: `exact` where a value fits as it is (`fitsAsIs`
 * unless given), `same` where a part must be the very set (invariant, or behind `&`; `standsAsIs`
 * unless given), and `entersAny` where a value goes into an `any` type (`entersAny` unless given).
 * A probe that may fail inside a match runs through `attempt`, so rules that keep
 * state (inference's bounds) can leave none behind when it does, and one of several tried to count
 * those that hold through `trial`, which leaves none behind either way.
 */
export interface ConversionRules extends Fitting {
  readonly exact?: ((expected: Type, found: Type) => boolean) | undefined;
  readonly same?: ((expected: Type, found: Type) => boolean) | undefined;
  readonly entersAny?: ((found: Type, target: AnyType) => boolean) | undefined;
  readonly attempt?: ((probe: () => boolean) => boolean) | undefined;
  readonly trial?: ((probe: () => boolean) => boolean) | undefined;
  /** Whether a question the fit asks holds now: surely; while inferring, not yet holds too. */
  readonly holds?: ((answer: Answer) => boolean) | undefined;
  readonly advise?: Advise | undefined; // While inferring only (literal-advice.ts).
}

/**
 * `ConversionRules` inside one match: the pairs of types whose parts are being related, and the
 * match itself, which parts are fitted by.
 */
export interface Matching
  extends Omit<ConversionRules, 'exact' | 'same' | 'entersAny' | 'attempt' | 'trial' | 'holds'>,
    PartsRelation {
  readonly exact: (expected: Type, found: Type) => boolean;
  readonly entersAny: (found: Type, target: AnyType) => boolean;
  readonly attempt: (probe: () => boolean) => boolean;
  readonly trial: (probe: () => boolean) => boolean;
  readonly holds: (answer: Answer) => boolean;
  /**
   * Whether this match is a value's whole fit, where a one-element tuple and its element convert;
   * a part's, a member's or a converted value's (`fits`) is not (§4.5).
   */
  readonly atTop: boolean;
}

/** How `found` fits `expected`; undefined when nothing makes it fit. */
export function fitOf(found: Type, expected: Type, fitting: Fitting): Fit | undefined {
  return matchConversion({ type: found }, expected, fitting);
}

/**
 * How `found` fits `expected` under `rules` (§4.2, §8.2, §6.4, §4.5): exact, converted once, or
 * put into a union, converted first.
 */
export function matchConversion(
  producer: TypedProducer,
  expected: Type,
  rules: ConversionRules,
): Fit | undefined {
  const found = producedAgainst(producer, expected, rules);
  return (
    matched(found, expected, matchingWith(rules)) ??
    numericFit(numericEvidence(producer, rules), expected, rules)
  );
}

/** Before committing a fit an integer spelling has the very singleton its expected type requests. */
export function producedAgainst(producer: TypedProducer, expected: Type, rules: Fitting): Type {
  return producer.numeric?.kind === 'integer' && isPrimitive(producer.type, 'Int')
    ? literalOrBase(producer.numeric.value, expected, rules)
    : producer.type;
}

/**
 * `rules` made the rules of one match. A part fits as any value does, but for the conversion
 * between a one-element tuple and its element, which stays at the top (§4.5): an `Array<(T,)>` is
 * no `Array<T>`, else the two would fit each other. So does a value a conversion made, which goes
 * into a difference whole (Rule 6) and is never converted so again: where the tuple's element takes
 * anything, the error type, it would be made a tuple again without end.
 */
function matchingWith(rules: ConversionRules): Matching {
  const exact = rules.exact ?? ((target: Type, source: Type) => fitsAsIs(source, target, rules));
  const matching: Matching = {
    ...rules,
    exact,
    same: rules.same ?? ((target, source) => standsAsIs(source, target, rules)),
    entersAny: rules.entersAny ?? ((found, target) => entersAny(found, target, rules)),
    attempt: rules.attempt ?? ((probe) => probe()),
    trial: rules.trial ?? ((probe) => probe()),
    holds: rules.holds ?? ((answer) => mustHold(answer, budgetReadingOf(rules))),
    relating: new UnfoldingPairs(),
    atTop: true,
    fits: (found, expected) => matched(found, expected, inner) !== undefined,
  };
  const inner: Matching = { ...matching, atTop: false };
  return matching;
}

/**
 * `fit` where a test sees through it, as `==` converts a side: undefined for one making a value a
 * one-element tuple or taking one's element out, since a one-element tuple is a tuple at run time
 * and no test sees through that conversion (proposal 21, Rule 9): a `(None,)` is never `none`.
 */
export function testedFit(fit: Fit | undefined): Fit | undefined {
  const kind = fit?.conversion.kind;
  return kind === 'tupled' || kind === 'untupled' ? undefined : fit;
}

/** `matchConversion` inside one match, whose parts share its pairs being related. */
function matched(found: Type, expected: Type, rules: Matching): Fit | undefined {
  // Unfolding takes a value apart; it names no type (§4.6). So a recursive type fits exactly as
  // written first, binding a variable to the type itself: `T` given a `Json` is `Json`, whose
  // static functions a witness search finds, never the union it unfolds to. As every exact
  // relation, it reads the values alone (../../type/alias-uses.ts): an associated use spelling one,
  // which inference never looks through, binds nothing as such.
  if (
    (found.kind === 'recursive' || expected.kind === 'recursive') &&
    rules.exact(unaliased(expected), unaliased(found))
  ) {
    return exactFit;
  }
  const value = unfolded(found);
  const place = unfolded(expected);
  return (
    ownConversion(value, place, rules) ??
    undecidedFit(value, place, rules) ??
    leftSideFit(value, place, rules) ??
    memberParameterFit(value, place, rules) ??
    uninhabitedFit(value, rules)
  );
}

/**
 * How a value of a type no value has fits anywhere, as `Never`'s does: it never exists, so nothing
 * converts it. Inclusion holds of it into every type (proposal 22, Rule 1), and a witness giving it
 * meets any result.
 */
function uninhabitedFit(found: Type, rules: Matching): Fit | undefined {
  return holdsNoValue(found, rules) ? exactFit : undefined;
}

/**
 * How a value of an open type (`isOpaque`), or one whose layout an instantiation decides
 * (`layoutDecided`), fits where its own type doesn't take it: where its type is below `expected`,
 * as each instantiation's two types fit (`undecided`). `T - None` is an `Int` at `T = Int?`, going into `T` as its member,
 * `T & any(Stringable)` an `Int` at `T = Int`, converted into `any(Stringable)`, and a `T` within
 * `Int?` an `Int` going into `Int?` as its member, or the very `Int?` (Rule 3).
 */
function undecidedFit(found: Type, expected: Type, rules: Matching): Fit | undefined {
  return (isOpaque(found) || !layoutDecided(found)) && isValueOf(found, expected, rules)
    ? { conversion: { kind: 'undecided' } }
    : undefined;
}

/**
 * How a value of a difference fits: as a value of its left side, which it is laid out as (Rule 6),
 * where every instantiation lays it out so; one whose layout an instantiation decides fits only as
 * it is below (`undecidedFit`).
 */
function leftSideFit(found: Type, expected: Type, rules: Matching): Fit | undefined {
  return found.kind === 'difference' && layoutDecided(found)
    ? matched(found.of, expected, rules)
    : undefined;
}

/** How `found` fits `expected` as its own type, as `matchConversion` says. */
function ownConversion(found: Type, expected: Type, rules: Matching): Fit | undefined {
  if (found.kind === 'error' || isPrimitive(found, 'Never') || rules.exact(expected, found)) {
    return exactFit;
  }
  if (expected.kind !== 'union') {
    const conversion = convertedInto(found, expected, rules);
    if (conversion !== undefined) {
      return { conversion };
    }
    return found.kind === 'union' && hasParts(expected)
      ? membersConverted(found, expected, rules)
      : undefined;
  }
  return unionFit(found, expected, rules);
}

/**
 * How a value of a member parameter `found` fits where its own type doesn't (§8.1): as its union's
 * values do, since it is one of them. Into a union holding every member of its own, it goes as
 * itself, which each instantiation makes the member it stands for; else as its union converts.
 */
function memberParameterFit(found: Type, expected: Type, rules: Matching): Fit | undefined {
  const union = unionStoodFor(found, rules);
  if (union === undefined) {
    return undefined;
  }
  if (
    expected.kind === 'union' &&
    membersOf(union).every((member) => hasMember(expected, member))
  ) {
    return { conversion: { kind: 'none' }, into: { union: expected, member: found } };
  }
  return matched(union, expected, rules);
}

/** Whether `type` is built of parts a conversion may convert one by one (§8.1). */
function hasParts(type: Type): boolean {
  return (
    type.kind === 'nominal' ||
    type.kind === 'tuple' ||
    type.kind === 'anonymous' ||
    type.kind === 'function'
  );
}

/**
 * Whether `found`, a trait bound a type meets, stands for `expected` as its trait's variance says
 * (§8.2): `Source<Int>` for `Source<Int?>` where `Source` only gives what it is given for.
 */
export function traitBoundFits(found: TraitBound, expected: TraitBound, fitting: Fitting): boolean {
  const rules = matchingWith(fitting);
  return (
    sameTraitBound(found, expected) ||
    pairsFit(
      pairedTraitBound(found, expected, () =>
        fitting.varianceOf(found.trait).map(argumentVariance),
      ),
      rules,
    )
  );
}

/** Whether `fit` converts nothing: the value has the expected type. */
export function isExact(fit: Fit): boolean {
  return fit.conversion.kind === 'none' && fit.into === undefined;
}

/** The diagnostic for a value of `found` at `at` that doesn't fit `expected`. */
export function misfitOf(
  fitting: Fitting,
  at: AnchoredSpan,
  producer: TypedProducer,
  expected: Type,
): Diagnostic<AnchoredSpan> {
  const found = producer.type;
  const problem = numericMisfit(fitting, producer, expected, at);
  if (problem !== undefined) {
    return problem;
  }
  if (!intoSeveral(found, expected, matchingWith(fitting))) {
    return (
      widerStructMisfit(
        { fitting, fits: (from, to) => fitOf(from, to, fitting) !== undefined },
        at,
        { found, expected },
      ) ?? typeMismatchOf(at, expected, found, fitting.packageOf)
    );
  }
  const [foundText = '', expectedText = ''] = typeTextsTogether(
    [found, expected],
    fitting.packageOf,
  );
  return checkerDiagnostics.severalConversions(at, foundText, expectedText);
}

/** That `found` is no `expected` at `at`, the two spelled together, so they never read alike. */
export function typeMismatchOf(
  at: AnchoredSpan,
  expected: Type,
  found: Type,
  packageOf: PackagesOf,
): Diagnostic<AnchoredSpan> {
  const [expectedText = '', foundText = ''] = typeTextsTogether([expected, found], packageOf);
  return concerning(checkerDiagnostics.typeMismatch(at, expectedText, foundText), {
    involves: [expected, found],
  });
}
