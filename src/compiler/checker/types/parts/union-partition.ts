/**
 * The common partition for matching unions. Which variables count as open belongs to the
 * match. Normal-form subtraction keeps member order for each caller's own search policy.
 */

import { sameNormalForm } from '../identity/identity.ts';
import type { OpenKey, Type } from '../type/index.ts';
import { openKeysIn } from './type-parts.ts';

/** Union members holding a variable of the caller's, and all fixed members, each in written order. */
export function partitionMembers(
  members: readonly Type[],
  isOpen: (key: OpenKey) => boolean = () => true,
) {
  const groups = Map.groupBy(members, (member) => openKeysIn(member).some(isOpen));
  return { open: groups.get(true) ?? [], fixed: groups.get(false) ?? [] };
}

/** Members left after removing each normal form in `taken`, preserving order and aliases. */
export function remainingMembers(
  members: readonly Type[],
  taken: readonly Type[],
): readonly Type[] {
  return members.filter((member) => !taken.some((other) => sameNormalForm(member, other)));
}
