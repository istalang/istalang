/**
 * Union and literal types (§4.2): building a union, which normalizes it, and taking one apart.
 *
 * - A union is a set of members, normalized by the rules every union follows
 *   (../type/union-members.ts): a member that is a union contributes its members, duplicates merge
 *   (by key, so an alias and the type it names are one member), no value sits in two members, and
 *   one member is that member, none `Never`.
 * - A recursive type (§4.6) whose body is a union is flattened: its members join the union, as a
 *   union member's do. A union equal to a recursive type it reaches is that type, written through
 *   its alias (identity/folding.ts `folded`), so `Json | Int` and `Json?` are `Json`.
 * - `unionOf` is the one constructor of a union from types, written, substituted
 *   (parts/type-parts.ts: `T | Int` with `T = Int` collapses, `T | any Stringable` with `T =
 *   String` too), joined or made optional, so normalization holds however a union was reached.
 * - Leaving members of a union out keeps the rest normalized against each other, so what remains
 *   (`unionOfNormalized`), what a `case` leaves to the cases after it, takes no rules.
 */

import { folded } from '../identity/folding.ts';
import { typeReading } from '../identity/identity.ts';
import { typeKeys } from '../identity/type-keys.ts';
import { unfolded, unfoldRecursive } from '../type/computed-types.ts';
import { membersOf, type Type } from '../type/index.ts';
import { isPrimitive, neverType, noneType } from '../type/primitives.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { absorbingMember, normalizedMembers, unionOfNormalized } from '../type/union-members.ts';

/**
 * The union of `members`, normalized (§4.2) by the program's `rules`; never a union of fewer than two
 * members.
 */
export function unionOf(members: readonly Type[], rules: TypeRules): Type {
  const flat = members.flatMap(memberTypesOf);
  return folded(unionOfNormalized(normalizedMembers(flat, typeReading, rules)));
}

/** The members `type` gives a union: a union's own, and those of the union a recursive type is. */
function memberTypesOf(type: Type): readonly Type[] {
  const value = type.kind === 'recursive' ? unfoldRecursive(type) : type;
  return value.kind === 'union' ? value.members : [type];
}

/** What remains of `type` without `removed`'s members; `Never` when nothing does. */
function withoutMembers(type: Type, removed: Type): Type {
  const gone = new Set(membersOf(removed).map((member) => typeKeys.typeKey(member)));
  const left = membersOf(type).filter((member) => !gone.has(typeKeys.typeKey(member)));
  return left.length === membersOf(type).length ? type : folded(unionOfNormalized(left));
}

/** `T | None`, which `T?` is (§4.2), normalized by the program's `rules`. */
export function optionalOf(type: Type, rules: TypeRules): Type {
  return unionOf([type, noneType], rules);
}

/**
 * What `type` holds beside `none` when it is a union holding `None` (`T` of `T?`); else undefined.
 */
export function optionalInner(type: Type): Type | undefined {
  return type.kind === 'union' && type.members.some((member) => isPrimitive(member, 'None'))
    ? withoutMembers(type, noneType)
    : undefined;
}

/**
 * What a value of `type` is where it isn't `none`, when `type` may hold `none` (§4.2, §10.4), as `??`,
 * `?.`, `!` and `case none` test it: a union holding `None`, without it, a recursive type left
 * unfolded, as a value of it is taken apart (`unfolded`); `Never` for `None`
 * itself, whose one value is `none`; or, where an `any` member took `None` whole, `type` itself,
 * `none` being one of the values that member holds. Undefined for a type never holding `none`.
 */
export function presentType(type: Type, rules: TypeRules): Type | undefined {
  if (isPrimitive(type, 'None')) {
    return neverType;
  }
  const inner = optionalInner(type);
  if (inner !== undefined) {
    return unfolded(inner);
  }
  return absorbingMember(membersOf(type), noneType, rules) === undefined ? undefined : type;
}
