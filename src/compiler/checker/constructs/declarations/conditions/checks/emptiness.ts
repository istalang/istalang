/**
 * Whether a condition is met by no type with values (proposal 22, Rule 2), decided by the
 * algebra's emptiness: an alternative asks for none where a type it bounds by is empty (`within`
 * two struct types meeting in `Never`), or one of its shape's entries asks for none, since a struct
 * storing that field has no value. A condition with no alternative left, two `exactly`s that
 * differ, asks for none too, and so does a union fixed whole one member of which no alternative
 * beside it takes (`leavesMemberOut`), and so does a known type it fixes its subject to that surely
 * misses its traits (`missesTraits`): `T: Point & Named`, with no `name` for `Point`. What the
 * algebra or conformance leaves undecided counts as met, so only a sure case is an error.
 */

import { anyOf } from '../../../../types/algebra/index.ts';
import { isEmpty } from '../../../../types/algebra/questions.ts';
import { leavesMemberOut } from '../../../../types/conditions/condition/normal-condition.ts';
import { distributedConjunction } from '../../../../types/conditions/reading/distributed.ts';
import { isKnown } from '../../../../types/parts/knowing.ts';
import { mayHold, mustHold } from '../../../../types/type/answers.ts';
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
    missesTraits(conjunction, rules) ||
    (shape?.entries.some((entry) => isUninhabited(entry.condition, rules)) ?? false)
  );
}

/**
 * Whether the one known type `conjunction` fixes its subject to surely misses what its traits ask:
 * a nominal or a primitive type, by `exactly`, or by `within`, which no other type with values is
 * but its literals, and they meet what it meets. A trait whose arguments name a type not known yet,
 * the subject a binder's condition names among them, is left out.
 */
function missesTraits({ within, exactly, traits }: Conjunction, rules: TypeRules): boolean {
  const type = exactly ?? within;
  const asked = traits.filter((bound) => bound.arguments.every(isKnown));
  return (
    type !== undefined &&
    asked.length > 0 &&
    (type.kind === 'nominal' || type.kind === 'primitive') &&
    isKnown(type) &&
    !mayHold(rules.meets(type, anyOf(asked, rules)), 'holds')
  );
}
