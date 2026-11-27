/**
 * What an or-pattern's alternatives agree on (§11.3): the names they bind, each with one type, and
 * what of the part they select between them, which a name bound to the whole (`A | B as x`) has.
 * The walk takes each alternative (../index.ts); these rules read what it found.
 *
 * - Alternatives selecting members of the part's union, downcasting a part of an `any` type or
 *   selecting literals through it select the union of what they select: `case Int | String as v`
 *   binds `v: Int | String`, as far as earlier cases left them (Rule 14.4). Where one selects
 *   nothing, the whole part is bound.
 */

import type { PartBinding } from '../../../../surface/patterns/checked-pattern.ts';
import type { PatternTest } from '../../../../surface/patterns/checked-tests.ts';
import type { AlgebraRules } from '../../../../types/algebra/algebra-rules.ts';
import { unionOf } from '../../../../types/algebra/index.ts';
import { sameNormalForm } from '../../../../types/identity/identity.ts';
import type { Type } from '../../../../types/type/index.ts';
import { narrowedTo, ownTypeOf, type ValuePart } from '../taking/parts.ts';

/**
 * What of `part` alternatives selecting by `selected`, each its test, select between them: where
 * each tests the members of the part's own union, or downcasts the part's own `any` type or selects
 * a literal through it, the part met with all they select; else the whole part.
 */
export function partSelected(
  part: ValuePart,
  selected: readonly (PatternTest | undefined)[],
  rules: AlgebraRules,
): ValuePart {
  const own = ownTypeOf(part);
  const covered: Type[] = [];
  for (const test of selected) {
    if (test?.kind === 'member' && test.union === own) {
      covered.push(...test.members);
    } else if (test?.kind === 'downcast' && test.from === own) {
      covered.push(test.to);
    } else {
      return part;
    }
  }
  return narrowedTo(part, unionOf(covered, rules), rules);
}

/**
 * Whether two alternatives bind the same names, each with the same type. A name bound at the error
 * type was reported where its type went wrong, so it agrees with any.
 */
export function sameNames(first: readonly PartBinding[], other: readonly PartBinding[]): boolean {
  const agree = (one: Type, another: Type) =>
    one.kind === 'error' || another.kind === 'error' || sameNormalForm(one, another);
  return (
    first.length === other.length &&
    first.every((binding) =>
      other.some((each) => each.name === binding.name && agree(each.type, binding.type)),
    )
  );
}
