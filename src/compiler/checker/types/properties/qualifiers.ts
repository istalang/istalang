/**
 * What a type parameter qualifies functions by (proposal 8, Rule 4): one whose union, as `in` names
 * it, holds only sendabilities is a sendability parameter, whatever spells the union; it is then a
 * member parameter as any other, its value one member, its bounds agreeing and joining by
 * `Sendability`'s order. Code reads the answer through the checker, which keeps it
 * (kind-entries.ts).
 */

import { sendabilities } from '../../../../foundation/language/well-known/marks.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { memberUnionOf } from '../conditions/reading/guarantees.ts';
import { membersOf } from '../type/index.ts';
import { type QualifierOrder, sendabilityOrder } from '../type/mark-orders.ts';

/**
 * The order `parameter` qualifies functions by, read from the union its condition ranges over;
 * undefined for any other parameter.
 */
export function qualifierParameterOf(
  checker: Pick<CheckerContext, 'conditionOf'>,
  parameter: TypeBinder,
): QualifierOrder | undefined {
  const union = memberUnionOf(checker.conditionOf(parameter));
  const members = union === undefined ? [] : membersOf(union);
  return members.length > 0 &&
    members.every(
      (member) =>
        member.kind === 'literal' && (sendabilities as readonly unknown[]).includes(member.value),
    )
    ? sendabilityOrder
    : undefined;
}
