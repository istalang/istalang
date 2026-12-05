/**
 * Whether a condition is met by no type with values (proposal 22, Rule 2), decided by the
 * algebra's emptiness: an alternative asks for none where a type it bounds by is empty (`within`
 * two struct types meeting in `Never`), or one of its shape's entries asks for none, since a struct
 * storing that field has no value. A condition with no alternative left, two `exactly`s that
 * differ, asks for none too, and so does a union fixed whole one member of which no alternative
 * beside it takes (`leavesMemberOut`). What the algebra leaves undecided counts as met, so only a sure case
 * is an error.
 */

import { isEmpty } from '../../../../types/algebra/questions.ts';
import { leavesMemberOut } from '../../../../types/conditions/condition/normal-condition.ts';
import { distributedConjunction } from '../../../../types/conditions/reading/distributed.ts';
import { mustHold } from '../../../../types/type/answers.ts';
import type { Condition, Conjunction } from '../../../../types/type/conditions/conditions.ts';
import type { TypeRules } from '../../../../types/type/type-rules.ts';

/** Whether no type with values meets `condition` (the banner). */
export function isUninhabited(condition: Condition, rules: TypeRules): boolean {
  return condition.alternatives.every(
    (alternative) =>
      leavesMemberOut(alternative, rules) ||
      distributedConjunction(alternative).every((conjunction) => asksForNone(conjunction, rules)),
  );
}

function asksForNone(conjunction: Conjunction, rules: TypeRules): boolean {
  const { memberOf, within, exactly, shape } = conjunction;
  const bounds = [memberOf, within, exactly].filter((type) => type !== undefined);
  return (
    bounds.some((type) => mustHold(isEmpty(type, rules), 'fails')) ||
    (shape?.entries.some((entry) => isUninhabited(entry.condition, rules)) ?? false)
  );
}
