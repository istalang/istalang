/**
 * Keeping the extremes of a list of types by inclusion (proposal 21, Rule 4): a union keeps the
 * members no other holds, a meet the parts held by no other. Of two equivalent ones the first in
 * the algebra's listing order is kept (keys.ts `byKey`), never the first written, so a normal form,
 * and its key, don't depend on the order its parts came in (note 3).
 *
 * A union asks only about members that can hold one another (design 3.5), so building one stays
 * near linear in its members: a member with a component (descriptors.ts) is below only members of
 * its component or of none, unless it is empty; and two members of one value each, of two keys,
 * hold neither the other.
 */

import type { Type } from '../type/index.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { type Component, componentOf, isOneValue } from './descriptors.ts';
import { byKey } from './keys.ts';
import { isBelow, isEmpty } from './questions.ts';

/** `members` but each below another kept one (the banner). */
export function mergedByInclusion(members: readonly Type[], rules: AlgebraRules): readonly Type[] {
  return withoutWithin(
    members,
    (member, other) => isBelow(member, other, rules).kind === 'yes',
    holdersAmong(members, rules),
  );
}

/**
 * `types` but each `within` another one kept, of two within each other the first listed kept: an
 * order being transitive, what a dropped one was within holds it too. Each type is compared only
 * with `candidates` of it, the types it may be within, every one unless given.
 */
export function withoutWithin(
  types: readonly Type[],
  within: (inner: Type, outer: Type) => boolean,
  candidates: (type: Type) => readonly Type[] = () => types,
): readonly Type[] {
  return types.filter(
    (type) =>
      !candidates(type).some(
        (other) =>
          other !== type && within(type, other) && (byKey(other, type) < 0 || !within(other, type)),
      ),
  );
}

/** The members of one component, apart by whether each holds one value. */
interface ComponentMembers {
  readonly oneValue: Type[];
  readonly others: Type[];
}

/** Which of `members` each one may be below, as the banner says. */
function holdersAmong(
  members: readonly Type[],
  rules: AlgebraRules,
): (member: Type) => readonly Type[] {
  const byComponent = new Map<Component, ComponentMembers>();
  const open: Type[] = [];
  for (const member of members) {
    const component = componentOf(member);
    if (component === undefined) {
      open.push(member);
    } else {
      const group = byComponent.get(component) ?? { oneValue: [], others: [] };
      byComponent.set(component, group);
      (isOneValue(member) ? group.oneValue : group.others).push(member);
    }
  }
  return (member) => {
    const component = componentOf(member);
    const group = component === undefined ? undefined : byComponent.get(component);
    if (group === undefined || mayBeEmpty(member, rules)) {
      return members;
    }
    return isOneValue(member)
      ? [...group.others, ...open]
      : [...group.oneValue, ...group.others, ...open];
  };
}

/** Whether `member`, of a component, may hold no value, and so be below every member (Rule 8). */
function mayBeEmpty(member: Type, rules: AlgebraRules): boolean {
  const built = member.kind === 'tuple' || member.kind === 'anonymous' || member.kind === 'nominal';
  return built && !isOneValue(member) && isEmpty(member, rules).kind !== 'no';
}
