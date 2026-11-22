/**
 * Fitting a value where a type is expected (§4.2, §5.2, §8.1, §8.2, §6.4, §4.5): the same type, a
 * value converted into an `any` type its type meets, a nominal struct's value into its equal shape,
 * a function made async where one of its parameters giving a future of its result is expected, a
 * one-element tuple and its element each where the other is expected, a literal type's value as its
 * base, or a value put into a union. These are the language's implicit conversions.
 *
 * - A value goes into a union as the member of its own type, else as the one member it converts
 *   into by one of the conversions above; converting into several is no fit, which the caller
 *   reports as such (`intoSeveral`). A union goes into a union holding each of its members, or
 *   their literals' bases. `T?` is `T | None`, so `Int` fits `Int?` as its `Int` member, and an
 *   `Int?` fits an `Int?` exactly.
 * - A value is converted into an `any` type or a shape, made async, or converted between a
 *   one-element tuple and its element where that type itself is expected, or a member of the union
 *   expected is, so the conversion comes first and at most once, then the value goes into the
 *   union: an `Email` fits `any(Notifier)?`. An `any` type converts into another whose
 *   constraints are among its own. A nominal struct's value converts into a shape its fields are,
 *   as the program says (`Fitting.shapeOf`); a shape never converts into a nominal struct. A
 *   recursive type's value is its body's, one type (§4.6), so it goes in and out as what it
 *   unfolds to.
 * - Into a difference, the conversion is chosen by its left side, which lays it out, and the one
 *   value it makes then holds none of what the difference takes out (Rule 6): `(0,)` never goes into
 *   `Int - 0`, its element being `0`. A meet or a difference over a type not known yet converts
 *   nothing: a value given for one bounds the type as one given for it does (§4.2), and goes in
 *   once an instantiation decides it.
 * - Where none of those fits, a value whose type is built of others converts part by part, each
 *   part as the variance of what holds it allows (§8.1, parts.ts): an `Array<fn()>` is an
 *   `Array<async fn()>`, and an `Array<Int>` an `Array<Int?>`; so does a union whose members each
 *   fit, one by its parts. A part converts as any value does, but for the conversion between a
 *   one-element tuple and its element, which stays at the top (§4.5).
 * - A member written with a type parameter is tried after the members without one, so inference
 *   binds it only to what the others don't take (§8.1): `T?` given an `Int?` binds `T` to `Int`.
 * - Whether a type meets a constraint is the program's to say (`Fitting`).
 * - A member parameter's value (`T in U`, §8.1) fits where its own type doesn't as a value of `U`
 *   does: it is one member of `U`, which each instantiation makes concrete.
 * - Why a value doesn't fit is worded once for every place that reports it, a value's own check and
 *   a call's argument alike (`misfitOf`): it converts into several members of the union expected,
 *   which makes no fit rather than a guess, or it doesn't fit at all.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/index.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { areDisjoint, isBelow } from '../../algebra/questions.ts';
import {
  hasMember,
  literalsBase,
  sameConstraint,
  sameNormalForm,
} from '../../identity/identity.ts';
import { UnfoldingPairs } from '../../identity/unfolding-pairs.ts';
import { layoutDecided, openKeysIn, reducesOnceKnown } from '../../parts/type-parts.ts';
import { typeTextsTogether } from '../../text/type-text.ts';
import { type Answer, budgetReadingOf, mustHold } from '../../type/answers.ts';
import { unfolded } from '../../type/computed-types.ts';
import { argumentVariance } from '../../type/form-variance.ts';
import type { Futures } from '../../type/function-types.ts';
import type {
  AnonymousStructType,
  AnyType,
  Constraint,
  Type,
  UnionType,
} from '../../type/index.ts';
import { membersOf } from '../../type/index.ts';
import { baseOf, isPrimitive } from '../../type/primitives.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { fitsAsIs, isValueOf, standsAsIs } from '../as-is.ts';
import type { MetInstantiation, ProposedInstantiation } from '../met-instantiation.ts';
import { splitProducts } from '../part-pairs.ts';
import { entersAny } from './any-entry.ts';
import { type Conversion, convertedValueOf } from './conversion.ts';
import { asyncFitOf } from './made-async.ts';
import { singleConversion } from './one-element-tuples.ts';
import { argumentsFitAs, fitsByParts, type PartsRelation } from './parts.ts';

/**
 * How a value fits: converted first, then, where `into` is given, put into that union, as its
 * `member` the converted value is a value of, or member by member from the union it is. A fit says
 * so in the types of the body that recorded it; an instantiation of a generic body fits its own
 * types again, keeping the member (surface/checked-body.ts `FitStep`).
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
export const exactFit: Fit = { conversion: { kind: 'none' } };

/**
 * What fitting needs of the program: the rules types are built by (../../type/type-rules.ts), the
 * instantiations a type meets an `any` type's constraints by, the shape a nominal struct's value
 * converts into, if any (§5.2), and the futures an async function's call gives (§6.4).
 */
export interface Fitting extends TypeRules, Futures {
  readonly shapeOf: (found: Type) => AnonymousStructType | undefined;
  /**
   * The instantiation of `constraint`'s trait `found` meets in its place, through the trait's
   * variance (§8.2), the program's one answer per type and constraint.
   */
  readonly metInstantiation: (found: Type, constraint: Constraint) => MetInstantiation;
  /**
   * The instantiations of `trait` a value of `found` may meet, each of its parameters found, none
   * sought (§8.2): what inference relates a value through where an `any` type is expected, those
   * of a type holding variables judged once they are known.
   */
  readonly proposedInstantiations: (
    found: Type,
    trait: TraitDeclaration,
  ) => readonly ProposedInstantiation[];
}

/**
 * How `matchConversion` compares leaf types: `exact` where a value fits as it is (`fitsAsIs`
 * unless given), `same` where a part must be the very set (invariant, or behind `&`; `standsAsIs`
 * unless given), `entersAny` where a value goes into an `any` type (`entersAny` unless given), and
 * `ordered` where a function's mark or sendability must be at or below another's, by its order
 * unless given. A probe that may fail inside a match runs through `attempt`, so rules that keep
 * state (inference's bounds) can leave none behind when it does, and one of several tried to count
 * those that hold through `trial`, which leaves none behind either way.
 */
export interface ConversionRules extends Fitting {
  readonly exact?: ((expected: Type, found: Type) => boolean) | undefined;
  readonly same?: ((expected: Type, found: Type) => boolean) | undefined;
  readonly entersAny?: ((found: Type, target: AnyType) => boolean) | undefined;
  readonly ordered?: PartsRelation['ordered'] | undefined;
  readonly attempt?: ((probe: () => boolean) => boolean) | undefined;
  readonly trial?: ((probe: () => boolean) => boolean) | undefined;
  /**
   * Whether a question the fit asks of its own holds now: surely, past its budget as the rules
   * read it; while inferring, one not yet decided holds, fitted again once the variables settle.
   */
  readonly holds?: ((answer: Answer) => boolean) | undefined;
}

/**
 * `ConversionRules` inside one match: the pairs of types whose parts are being related, and the
 * match itself, which parts are fitted by.
 */
interface Matching
  extends Omit<
      ConversionRules,
      'exact' | 'same' | 'entersAny' | 'ordered' | 'attempt' | 'trial' | 'holds'
    >,
    PartsRelation {
  readonly exact: (expected: Type, found: Type) => boolean;
  readonly entersAny: (found: Type, target: AnyType) => boolean;
  readonly attempt: (probe: () => boolean) => boolean;
  readonly trial: (probe: () => boolean) => boolean;
  readonly holds: (answer: Answer) => boolean;
}

/** How `found` fits `expected`; undefined when nothing makes it fit. */
export function fitOf(found: Type, expected: Type, fitting: Fitting): Fit | undefined {
  return matchConversion(found, expected, fitting);
}

/**
 * How `found` fits `expected` under `rules` (§4.2, §8.2, §6.4, §4.5): exact, converted once, or
 * put into a union, converted first.
 */
export function matchConversion(
  found: Type,
  expected: Type,
  rules: ConversionRules,
): Fit | undefined {
  return matched(found, expected, matchingWith(rules));
}

/**
 * `rules` made the rules of one match. A part fits as any value does, but for the conversion
 * between a one-element tuple and its element, which stays at the top (§4.5): an `Array<(T,)>` is
 * no `Array<T>`, else the two would fit each other.
 */
function matchingWith(rules: ConversionRules): Matching {
  const exact = rules.exact ?? ((target: Type, source: Type) => fitsAsIs(source, target, rules));
  const matching: Matching = {
    ...rules,
    exact,
    same: rules.same ?? ((target, source) => standsAsIs(source, target, rules)),
    entersAny: rules.entersAny ?? ((found, target) => entersAny(found, target, rules)),
    ordered: rules.ordered ?? ((order, lower, upper) => order.below(lower, upper, sameNormalForm)),
    attempt: rules.attempt ?? ((probe) => probe()),
    trial: rules.trial ?? ((probe) => probe()),
    holds: rules.holds ?? ((answer) => mustHold(answer, budgetReadingOf(rules))),
    relating: new UnfoldingPairs(),
    fits: (found, expected) => testedFit(matched(found, expected, matching)) !== undefined,
  };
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
  const value = unfolded(found);
  const place = unfolded(expected);
  return (
    ownConversion(value, place, rules) ??
    undecidedFit(value, place, rules) ??
    leftSideFit(value, place, rules) ??
    memberParameterFit(value, place, rules)
  );
}

/**
 * How a value whose layout an instantiation decides fits (`layoutDecided`): where its type is
 * below `expected`, as each instantiation's two types fit (`undecided`). `T - None` is an `Int`
 * at `T = Int?`, going into `T` as its member, and `T & any(Stringable)` an `Int` at `T = Int`,
 * converted into `any(Stringable)`.
 */
function undecidedFit(found: Type, expected: Type, rules: Matching): Fit | undefined {
  return !layoutDecided(found) && isValueOf(found, expected, rules)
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
  if (found.kind === 'union') {
    return rules.attempt(() =>
      found.members.every((member) => intoMember(member, expected, rules) !== undefined),
    )
      ? { conversion: { kind: 'none' }, into: { union: expected } }
      : (intoAnyMember(found, expected, rules) ?? membersConverted(found, expected, rules));
  }
  return intoOneMember(found, expected, rules) ?? splitFit(found, expected, rules);
}

/**
 * A product whose part is a union, put into the union `expected` as each of its products does,
 * split by the member that part holds (../part-pairs.ts): `(Int, String | Bool)` fits
 * `(Int, String) | (Int, Bool)`; undefined where one of them doesn't fit.
 */
function splitFit(found: Type, expected: UnionType, rules: Matching): Fit | undefined {
  const products = splitProducts(found);
  return products !== undefined &&
    rules.attempt(() => products.every((product) => rules.fits(product, expected)))
    ? { conversion: { kind: 'split', to: expected } }
    : undefined;
}

/**
 * A value of `found`, no union, put into the one member of the union `expected` it goes into: its
 * own type's (`ownMember`), else the one it converts into; undefined for none or several.
 */
function intoOneMember(found: Type, expected: UnionType, rules: Matching): Fit | undefined {
  const own = ownMember(found, expected, rules);
  if (own !== undefined) {
    return { conversion: { kind: 'none' }, into: { union: expected, member: own } };
  }
  const [only, ...others] = membersConverting(found, expected, rules);
  const conversion = only === undefined ? undefined : convertedInto(found, unfolded(only), rules);
  return conversion === undefined || others.length > 0
    ? undefined
    : { conversion, into: { union: expected, member: only } };
}

/**
 * How a value of a member parameter `found` fits where its own type doesn't (§8.1): as its union's
 * values do, since it is one of them. Into a union holding every member of its own, it goes as
 * itself, which each instantiation makes the member it stands for; else as its union converts.
 */
function memberParameterFit(found: Type, expected: Type, rules: Matching): Fit | undefined {
  const union = rules.memberUnionOf(found);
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

/**
 * How `found`, no union, converts into `expected`, no union either; undefined when it can't. Into a
 * difference `A - P` known now, laid out as an `A`, the conversion is chosen by `A`, and the one
 * value it makes must then hold none of `P`'s (Rule 6): `(0,)` never goes into `Int - 0`, its
 * element being `0`. One over a type not known yet converts nothing until an instantiation decides
 * it (§4.2).
 */
function convertedInto(found: Type, expected: Type, rules: Matching): Conversion | undefined {
  if (expected.kind !== 'difference' || reducesOnceKnown(expected)) {
    return ownConvertedInto(found, expected, rules);
  }
  const { of, minus } = expected;
  let conversion: Conversion | undefined;
  const held = rules.attempt(() => {
    conversion = rules.exact(of, found) ? { kind: 'none' } : convertedInto(found, of, rules);
    const value = conversion === undefined ? undefined : convertedValueOf(found, conversion);
    if (value === undefined) {
      return false;
    }
    // Another value the conversion makes goes into the difference as any value does (Rule 6), so a
    // literal it holds open is held by the difference, which keeps it (§4.3).
    return value === found
      ? rules.holds(areDisjoint(value, minus, rules))
      : rules.fits(value, expected);
  });
  return held ? conversion : undefined;
}

/** `convertedInto`, `expected` no difference known now. */
function ownConvertedInto(found: Type, expected: Type, rules: Matching): Conversion | undefined {
  const made = asyncFitOf(found, expected, rules);
  if (made !== undefined) {
    return { kind: 'async', to: made };
  }
  const single = singleConversion(found, expected, rules.exact);
  if (single !== undefined) {
    return { kind: single };
  }
  if (expected.kind === 'any') {
    return rules.entersAny(found, expected) ? { kind: 'any', to: expected } : undefined;
  }
  if (expected.kind === 'anonymous') {
    const shape = found.kind === 'anonymous' ? found : rules.shapeOf(found);
    if (shape !== undefined && rules.exact(expected, shape)) {
      return { kind: 'shape', to: expected };
    }
  }
  if (isLiteralOf(found, expected, rules.exact)) {
    return { kind: 'base' };
  }
  return rules.attempt(() => fitsByParts(found, expected, rules))
    ? { kind: 'parts', to: expected }
    : undefined;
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
 * A union whose members each fit `expected`, one converted by its parts at least, so the whole union
 * converts member by member (§8.1): `Int | Array<Int>` into `Int? | Array<Int?>`, and, as an
 * instantiation may collapse the union expected, `Array<Int?> | Array<Int>` into `Array<Int?>`,
 * a type built of parts; never into a type parameter, which a union fills only as a whole.
 */
function membersConverted(found: UnionType, expected: Type, rules: Matching): Fit | undefined {
  return rules.attempt(() => found.members.every((member) => rules.fits(member, expected)))
    ? { conversion: { kind: 'parts', to: expected } }
    : undefined;
}

/**
 * Whether `found` is a literal type, or a union of literals, all of `base`'s base; the keys of a
 * struct not known yet are String literals too (§5.2).
 */
function isLiteralOf(
  found: Type,
  base: Type,
  exact: (expected: Type, found: Type) => boolean,
): boolean {
  return membersOf(found).every(
    (member) =>
      (member.kind === 'literal' || member.kind === 'keys') && exact(base, baseOf(member)),
  );
}

/**
 * A union converted whole into the one `any` member of `expected` that each of its members meets,
 * then put into it (§4.2): `Email | Sms` fits `any(Named)?`; undefined when no one member takes it.
 */
function intoAnyMember(found: UnionType, expected: UnionType, rules: Matching): Fit | undefined {
  const [only, ...others] = expected.members.filter(
    (member): member is AnyType =>
      member.kind === 'any' && rules.trial(() => rules.entersAny(found, member)),
  );
  return only === undefined || others.length > 0 || !rules.entersAny(found, only)
    ? undefined
    : { conversion: { kind: 'any', to: only }, into: { union: expected, member: only } };
}

/**
 * A member of `expected` that `member`, a member of a union found, goes into: its own, its base
 * when it is a literal or a member parameter standing for one (`literalsBase`), or an `any`
 * member holding its values (§4.2, the algebra's `isBelow`), which holds it as its own type; or
 * undefined.
 */
function intoMember(member: Type, expected: UnionType, rules: Matching): Type | undefined {
  const holding = (each: Type): each is AnyType =>
    each.kind === 'any' && mustHold(isBelow(member, each, rules), budgetReadingOf(rules));
  return (
    ownMember(member, expected, rules) ??
    baseMember(member, expected, rules) ??
    expected.members.find(holding)
  );
}

/** The member of `expected` that `member`'s values are values of as their base, if any. */
function baseMember(member: Type, expected: UnionType, rules: Matching): Type | undefined {
  const literals = rules.memberUnionOf(member) ?? member;
  const base = literals === undefined ? undefined : literalsBase(literals);
  return base !== undefined && hasMember(expected, base) ? base : undefined;
}

/**
 * The member of `expected` that is `found`'s own type: one written without a type parameter, else
 * one written with one that takes it, so inference binds a parameter only to what the others
 * don't take (§8.1).
 */
function ownMember(found: Type, expected: UnionType, rules: Matching): Type | undefined {
  const isGeneric = (member: Type) => openKeysIn(member).length > 0;
  const isOwn = (member: Type) => rules.exact(member, found);
  return (
    expected.members.find((member) => !isGeneric(member) && isOwn(member)) ??
    expected.members.find((member) => isGeneric(member) && isOwn(member))
  );
}

/**
 * The members of the union `expected` that a value of `found`, no union and of none of its members'
 * own types, converts into: each tried alone, leaving nothing behind, so what one binds never
 * decides another, and the one it goes into converted again for good.
 */
function membersConverting(found: Type, expected: UnionType, rules: Matching): readonly Type[] {
  return expected.members.filter((member) =>
    // A recursive member stands for what it unfolds to (§4.6), which is what converts.
    rules.trial(() => convertedInto(found, unfolded(member), rules) !== undefined),
  );
}

/**
 * Whether a value of `found` would go into a union `expected` as several of its members, each by
 * a conversion: a fit refused as ambiguous rather than as a mismatch.
 */
function intoSeveral(found: Type, expected: Type, fitting: Fitting): boolean {
  if (expected.kind !== 'union' || found.kind === 'union') {
    return false;
  }
  const rules = matchingWith(fitting);
  return (
    ownMember(found, expected, rules) === undefined &&
    membersConverting(found, expected, rules).length > 1
  );
}

/**
 * Whether `found`, a constraint a type meets, stands for `expected` as its trait's variance says
 * (§8.2): `Source<Int>` for `Source<Int?>` where `Source` only gives what it is given for.
 */
export function constraintFits(found: Constraint, expected: Constraint, fitting: Fitting): boolean {
  const rules = matchingWith(fitting);
  return (
    sameConstraint(found, expected) ||
    (found.trait === expected.trait &&
      argumentsFitAs(
        fitting.varianceOf(found.trait).map(argumentVariance),
        found.arguments,
        expected.arguments,
        rules,
      ))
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
  found: Type,
  expected: Type,
): Diagnostic<AnchoredSpan> {
  if (!intoSeveral(found, expected, fitting)) {
    return typeMismatchOf(at, expected, found);
  }
  const [foundText = '', expectedText = ''] = typeTextsTogether([found, expected]);
  return checkerDiagnostics.severalConversions(at, foundText, expectedText);
}

/** That `found` is no `expected` at `at`, the two spelled together, so they never read alike. */
export function typeMismatchOf(
  at: AnchoredSpan,
  expected: Type,
  found: Type,
): Diagnostic<AnchoredSpan> {
  const [expectedText = '', foundText = ''] = typeTextsTogether([expected, found]);
  return checkerDiagnostics.typeMismatch(at, expectedText, foundText);
}
