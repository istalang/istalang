/**
 * The rules-free core of normalizing a union's members (§4.2, proposal 21 design 2.3), in one home
 * for every union built: the algebra's `unionOf` (../algebra/, which reaches it only through
 * identity.ts) over types, then merging by inclusion, and recursive terms (recursive-terms.ts) over
 * their slots and their rebuilt unions, whose members only flattening brings together. Each reads its members through a `MemberReading`, so the
 * rules never depend on how a member is held.
 *
 * - The error type makes the whole union the error type: a diagnostic already explained it.
 * - A union is a set of members: duplicates merge by key, `Never` drops out.
 * - A literal merges into its base where the base is a member, and `true | false` is `Bool`.
 * - It reads no program's rules: a member held by another, an `any` member's among them, merges in
 *   the algebra's `unionOf` and `recursiveOf`, which need the graph closed (Rule 4).
 */

import type { Type } from '../type/index.ts';
import { literalBase } from '../type/literals.ts';
import { isPrimitive, primitiveType } from '../type/primitives.ts';

/** How members of a union are read: each one's type and key, and the member a type merges to. */
export interface MemberReading<Member> {
  readonly typeOf: (member: Member) => Type;
  readonly keyOf: (member: Member) => string;
  /** The member standing for `type`, which merging builds (`Bool` for `true | false`). */
  readonly memberOf: (type: Type) => Member;
}

/**
 * `members`, flattened already, normalized as the banner says: the first error member alone, else
 * every member distinct, literals merged into their bases, in the order given.
 */
export function normalizedMembers<Member>(
  members: readonly Member[],
  reading: MemberReading<Member>,
): readonly Member[] {
  const error = members.find((member) => reading.typeOf(member).kind === 'error');
  return error === undefined ? mergedLiterals(distinctMembers(members, reading), reading) : [error];
}

/** `members` without `Never` and without a member another one is, by key. */
function distinctMembers<Member>(
  members: readonly Member[],
  reading: MemberReading<Member>,
): readonly Member[] {
  const keys = new Set<string>();
  return members.filter((member) => {
    const key = reading.keyOf(member);
    if (isPrimitive(reading.typeOf(member), 'Never') || keys.has(key)) {
      return false;
    }
    keys.add(key);
    return true;
  });
}

/**
 * Distinct `members` with each literal merged into its base where it is a member, `true | false`
 * into `Bool`.
 */
function mergedLiterals<Member>(
  members: readonly Member[],
  reading: MemberReading<Member>,
): readonly Member[] {
  const types = members.map(reading.typeOf);
  const bases = new Set(types.flatMap((type) => (type.kind === 'primitive' ? [type.name] : [])));
  const bools = new Set(types.flatMap((type) => (type.kind === 'literal' ? [type.value] : [])));
  const hasBool = bools.has(true) && bools.has(false);
  return members.flatMap((member): Member[] => {
    const type = reading.typeOf(member);
    if (type.kind !== 'literal') {
      return [member];
    }
    const base = literalBase(type.value);
    if (bases.has(base)) {
      return [];
    }
    if (base === 'Bool' && hasBool) {
      return type.value === true ? [reading.memberOf(primitiveType('Bool'))] : [];
    }
    return [member];
  });
}
