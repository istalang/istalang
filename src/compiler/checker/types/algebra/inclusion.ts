/**
 * Keeping the extremes of a list of types by inclusion (proposal 21, Rule 4): a union keeps the
 * members no other holds, a meet the parts held by no other. Of two equivalent ones the first in
 * the algebra's listing order is kept (keys.ts `byKey`), never the first written, so a normal form,
 * and its key, don't depend on the order its parts came in (note 3).
 *
 * A union asks only about members that can hold one another (design 3.5), so building one stays
 * near linear in its members: a member with a component (emptiness/descriptors.ts) is below only
 * members of its component or of none, and two members of one value each, of two keys, hold neither
 * the other. A member holding no value drops out where its form alone decides it, a tuple or
 * anonymous struct holding `Never` or a recursive type with no exit, so no empty member is kept in
 * place of another whichever order they came in. One empty only by its declaration's parts (Rule 8)
 * is never asked about alone: unions are built while declarations are resolved, so their parts may
 * not be readable yet, and a member holding no value changes no set.
 */

import { unionMergedBy } from '../identity/identity.ts';
import { mustHold } from '../type/answers.ts';
import type { Type } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';
import { holdsRecursion, typeChildren } from '../type/type-children.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { type Component, componentOf } from './emptiness/descriptors.ts';
import { byKey } from './keys.ts';
import { holdsOneValueByForm, isBelow, isEmpty } from './questions.ts';

/**
 * The union of `types` in its normal form: the rules-free core, then every member below another
 * merged into it (Rule 4), an equivalent one into the first listed (the banner).
 */
export function mergedUnionOf(types: readonly Type[], rules: AlgebraRules): Type {
  return unionMergedBy(types, (members) => mergedByInclusion(members, rules));
}

/** `members` but each below another kept one (the banner). */
function mergedByInclusion(members: readonly Type[], rules: AlgebraRules): readonly Type[] {
  const valued = members.filter(
    (member) => !(emptyByForm(member) && mustHold(isEmpty(member, rules), 'fails')),
  );
  return withoutWithin(
    valued,
    (member, other) => mustHold(isBelow(member, other, rules), 'fails'),
    holdersAmong(valued),
  );
}

/**
 * Whether `type` may be empty by its form alone, which a question settles reading no declaration: a
 * tuple or anonymous struct holding `Never`, or a type holding recursion, which may have no exit.
 */
function emptyByForm(type: Type): boolean {
  return holdsNever(type) || holdsRecursion(type);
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

/**
 * Whether `type` is a tuple or anonymous struct holding `Never` as an item, at any depth: empty by
 * its form.
 */
function holdsNever(type: Type): boolean {
  const items = type.kind === 'tuple' || type.kind === 'anonymous' ? typeChildren(type) : [];
  return items.some((item) => isPrimitive(item, 'Never') || holdsNever(item));
}

/** The members of one component, apart by whether each holds one value. */
interface ComponentMembers {
  readonly oneValue: Type[];
  readonly others: Type[];
}

/** Which of `members` each one may be below, as the banner says. */
function holdersAmong(members: readonly Type[]): (member: Type) => readonly Type[] {
  const byComponent = new Map<Component, ComponentMembers>();
  const open: Type[] = [];
  for (const member of members) {
    const component = componentOf(member);
    if (component === undefined) {
      open.push(member);
    } else {
      const group = byComponent.get(component) ?? { oneValue: [], others: [] };
      byComponent.set(component, group);
      (holdsOneValueByForm(member) ? group.oneValue : group.others).push(member);
    }
  }
  return (member) => {
    const component = componentOf(member);
    const group = component === undefined ? undefined : byComponent.get(component);
    if (group === undefined) {
      return members;
    }
    return holdsOneValueByForm(member)
      ? [...group.others, ...open]
      : [...group.oneValue, ...group.others, ...open];
  };
}
