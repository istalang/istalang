/**
 * One home for type identity (§4.2, §5.2): two types are one normal form exactly when their keys
 * are equal (type-keys/index.ts), so no second, structural notion of sameness can drift from the
 * key every map keyed by type uses. An anonymous struct is the same normal form wherever and in
 * whatever order it is written, and an alias is the type it names, because the key says so.
 *
 * What compares by key lives here too: constraints compared one by one, a union's member found by
 * key or held as a literal's base, the one base of a union of literals, and members read as the
 * types they are.
 */

import { sameItems } from '../../../../foundation/structures/equality.ts';
import { membersOf, type TraitBound, type TraitBoundOf, type Type } from '../type/index.ts';
import { literalBaseOf } from '../type/literals.ts';
import { isPrimitive, neverType } from '../type/primitives.ts';
import { folded } from './folding.ts';
import { typeKeys } from './type-keys/index.ts';
import { type MemberReading, normalizedMembers } from './union-members.ts';

/**
 * Whether two types are one normal form: their keys are equal. A table or cache key, or lowering,
 * reads identity so; a verdict a user sees asks set equality instead.
 */
export function sameNormalForm(first: Type, second: Type): boolean {
  return first === second || typeKeys.typeKey(first) === typeKeys.typeKey(second);
}

/** Whether two constraints are one trait with the same arguments. */
export function sameTraitBound(first: TraitBound, second: TraitBound): boolean {
  return sameTraitBoundBy(first, second, sameNormalForm);
}

/** Whether two trait bounds are one trait, each argument the same as `sameArgument` says. */
export function sameTraitBoundBy<Argument>(
  first: TraitBoundOf<Argument>,
  second: TraitBoundOf<Argument>,
  sameArgument: (first: Argument, second: Argument) => boolean,
): boolean {
  return first.trait === second.trait && sameItems(sameArgument)(first.arguments, second.arguments);
}

/** Whether `member` is one of `type`'s members. */
export function hasMember(type: Type, member: Type): boolean {
  const key = typeKeys.typeKey(member);
  return membersOf(type).some((each) => typeKeys.typeKey(each) === key);
}

/**
 * The member of `type` a value of `held` is held as (§4.3, §8.1): `held` itself, else a literal's
 * or a struct key's base, whose value it is; undefined when `type` has neither.
 */
export function memberHolding(type: Type, held: Type): Type | undefined {
  if (hasMember(type, held)) {
    return held;
  }
  const base = literalBaseOf(held);
  return base !== undefined && hasMember(type, base) ? base : undefined;
}

/**
 * The base a literal type, or a union of literals of one base, widens to, the keys of a struct not
 * known yet being Strings (§5.2); else undefined.
 */
export function sharedLiteralBase(type: Type): Type | undefined {
  const bases = membersOf(type).map(literalBaseOf);
  const [first] = bases;
  return first !== undefined &&
    bases.every((base) => base !== undefined && typeKeys.typeKey(base) === typeKeys.typeKey(first))
    ? first
    : undefined;
}

/** Members read as the types they are. */
const typeReading: MemberReading<Type> = {
  typeOf: (type) => type,
  keyOf: (type) => typeKeys.typeKey(type),
  memberOf: (type) => type,
};

/**
 * What a union holding `None` holds beside it as it is written, `T` of `T?`; undefined for any
 * other type. It reads the members, for layouts, keys and messages; whether a value may be `none`
 * is the algebra's question (`mayBeNone`), which sees through an `any` type or a type parameter
 * too.
 */
export function optionalInner(type: Type): Type | undefined {
  return type.kind === 'union' && type.members.some((member) => isPrimitive(member, 'None'))
    ? folded(
        unionMergedBy(
          type.members.filter((member) => !isPrimitive(member, 'None')),
          alreadyMerged,
        ),
      )
    : undefined;
}

/**
 * The union of `types`, their members flattened, by the rules-free core (union-members.ts), then
 * merged by `merge`: by inclusion (Rule 4) for the algebra (../algebra/inclusion.ts
 * `mergedUnionOf`), which reads the program's rules, or `alreadyMerged`. Every other union is the
 * algebra's `unionOf`. Never a union of fewer than two.
 */
export function unionMergedBy(
  types: readonly Type[],
  merge: (members: readonly Type[]) => readonly Type[],
): Type {
  const members = merge(normalizedMembers(types.flatMap(membersOf), typeReading));
  const [only] = members;
  return members.length <= 1 ? (only ?? neverType) : { kind: 'union', members };
}

/**
 * Members of a union already merged by inclusion, respelled or read apart (`optionalInner`,
 * `unaliased`): Rule 4 still holds among them, so `unionMergedBy` merges none again.
 */
export function alreadyMerged(members: readonly Type[]): readonly Type[] {
  return members;
}
