/** A union chooses its own member first, then probes alternatives in isolation. Existing
 * unions carry their selected members into the new representation without reinterpreting them. */
import { isBelow } from '../../algebra/questions.ts';
import { unionStoodFor } from '../../conditions/reading/open-bounds.ts';
import { hasMember, sharedLiteralBase } from '../../identity/identity.ts';
import { partitionMembers } from '../../parts/union-partition.ts';
import { budgetReadingOf, mustHold } from '../../type/answers.ts';
import { type AnyType, isBareOpen, type Type, type UnionType } from '../../type/index.ts';
import { unfolded } from '../../type/recursive-types.ts';
import { splitProducts } from '../conversion-parts.ts';
import { convertedInto } from './conversions/conversion.ts';
import { singleConversion } from './conversions/one-element-tuples.ts';
import type { Fit, Matching } from './index.ts';

export function unionFit(found: Type, expected: UnionType, rules: Matching): Fit | undefined {
  if (found.kind === 'union') {
    return rules.attempt(() =>
      found.members.every((member) => intoMember(member, expected, rules) !== undefined),
    )
      ? { conversion: { kind: 'none' }, into: { union: expected } }
      : (intoAnyMember(found, expected, rules) ?? membersConverted(found, expected, rules));
  }
  return (
    intoOneMember(found, expected, rules) ??
    splitFit(found, expected, rules) ??
    untupledWhole(found, expected, rules)
  );
}

/**
 * A one-element tuple untupled into the union whole, its element holding values of several of its
 * members: the conversion applies to the whole value once, before any conversion into a union
 * (§4.5), so `(if k: 1 else: "a",)` goes into an `Int | String`. It is the last resort rather than
 * tried before the union's members: `(1,)` into an `Int | String` must still go into its member
 * `Int` (`intoOneMember`), which the union's tag records; untupled into the whole first, it would
 * hold no member.
 */
function untupledWhole(found: Type, expected: UnionType, rules: Matching): Fit | undefined {
  return rules.atTop &&
    rules.attempt(() => singleConversion(found, expected, rules.exact) === 'untupled')
    ? { conversion: { kind: 'untupled' } }
    : undefined;
}

/**
 * A product whose part is a union, put into the union `expected` as each of its products does,
 * split by the member that part holds (../conversion-parts.ts): `(Int, String | Bool)` fits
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
 * A union whose members each fit `expected`, one converted by its parts at least, so the whole union
 * converts member by member (§8.1): `Int | Array<Int>` into `Int? | Array<Int?>`, and, as an
 * instantiation may collapse the union expected, `Array<Int?> | Array<Int>` into `Array<Int?>`,
 * a type built of parts; never into a type parameter, which a union fills only as a whole.
 */
export function membersConverted(
  found: UnionType,
  expected: Type,
  rules: Matching,
): Fit | undefined {
  return rules.attempt(() => found.members.every((member) => rules.fits(member, expected)))
    ? { conversion: { kind: 'parts', to: expected } }
    : undefined;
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
 * when it is a literal or a member parameter standing for one (`sharedLiteralBase`), or an `any`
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
  const base = sharedLiteralBase(unionStoodFor(member, rules) ?? member);
  return base !== undefined && hasMember(expected, base) ? base : undefined;
}

/**
 * The member of `expected` that is `found`'s own type: one written without a type parameter, else
 * one written with one that takes it, so inference binds a parameter only to what the others don't
 * take (§4.2, §8.1). A member that is a bare type parameter takes any value, so it is tried after
 * the members built of one: `T | Thunk<T>` and `Thunk<T> | T` take a closure alike, as `Thunk<T>`,
 * binding `T` to its result.
 */
function ownMember(found: Type, expected: UnionType, rules: Matching): Type | undefined {
  const { fixed, open } = partitionMembers(expected.members);
  const isOwn = (member: Type) => rules.exact(member, found);
  return fixed.find(isOwn) ?? catchAllLast(open).find(isOwn);
}

/** `members` with the bare type parameters among them moved last, the rest in written order. */
function catchAllLast(members: readonly Type[]): readonly Type[] {
  return [...members.filter((member) => !isBareOpen(member)), ...members.filter(isBareOpen)];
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
export function intoSeveral(found: Type, expected: Type, rules: Matching): boolean {
  if (expected.kind !== 'union' || found.kind === 'union') {
    return false;
  }
  return (
    ownMember(found, expected, rules) === undefined &&
    membersConverting(found, expected, rules).length > 1
  );
}
