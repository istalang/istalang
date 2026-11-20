/**
 * One home for type identity (§4.2, §5.2): two types are the same type exactly when their keys are
 * equal (type-keys.ts), so no second, structural notion of sameness can drift from the key every
 * map keyed by type uses. A shape is the same type wherever and in whatever order it is written,
 * and an alias is the type it names, because the key says so.
 *
 * The exact relations built on it live here too: assignability, which only `Never`, a future of
 * it, the error type and a function's looser header (`functionFits`) widen, and constraints
 * compared one by one. A future of `Never` never gives a value, so it is a future of any type
 * (§6.4), as `Never` is a value of any type (§4.1).
 */

import { sameItems } from '../../../../foundation/structures/equality.ts';
import { type Constraint, membersOf, type Type } from '../type/index.ts';
import { baseOf } from '../type/primitives.ts';
import type { MemberReading } from '../type/union-members.ts';
import { typeKeys } from './type-keys.ts';

/** Whether two types are the same type: their keys are equal. */
export function sameType(first: Type, second: Type): boolean {
  return first === second || typeKeys.typeKey(first) === typeKeys.typeKey(second);
}

/** Whether two constraints are one trait with the same arguments. */
export function sameConstraint(first: Constraint, second: Constraint): boolean {
  return first.trait === second.trait && sameItems(sameType)(first.arguments, second.arguments);
}

/** Whether `member` is one of `type`'s members. */
export function hasMember(type: Type, member: Type): boolean {
  const key = typeKeys.typeKey(member);
  return membersOf(type).some((each) => typeKeys.typeKey(each) === key);
}

/**
 * The base a literal type, or a union of literals of one base, widens to, the keys of a struct not
 * known yet being Strings (§5.2); else undefined.
 */
export function literalsBase(type: Type): Type | undefined {
  const bases = membersOf(type).map((member) =>
    member.kind === 'literal' || member.kind === 'keys' ? baseOf(member) : undefined,
  );
  const [first] = bases;
  return first !== undefined &&
    bases.every((base) => base !== undefined && typeKeys.typeKey(base) === typeKeys.typeKey(first))
    ? first
    : undefined;
}

/** Members read as the types they are. */
export const typeReading: MemberReading<Type> = {
  typeOf: (type) => type,
  keyOf: (type) => typeKeys.typeKey(type),
  memberOf: (type) => type,
};
