/**
 * What a type is known to meet once a test took a type out of it (proposal 22 Rule 3, decision
 * 25): a union condition narrowed alternative by alternative, `known`'s difference entry
 * (./known.ts).
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { differenceOf } from '../../algebra/index.ts';
import { isBelow } from '../../algebra/questions.ts';
import { alternativesOf, conditionChanged, eitherOf } from '../../conditions/condition/index.ts';
import { typeBoundOf } from '../../conditions/reading/guarantees.ts';
import { mustHold } from '../../type/answers.ts';
import type { Condition } from '../../type/conditions/conditions.ts';
import type { Type } from '../../type/index.ts';

/**
 * `condition` with what `minus` takes out taken out of it (proposal 22 Rule 3): the alternatives
 * whose relations hold only values of it dropped, and the rest's `within` bounds left without it, so
 * `S["meta"] - None` under `meta: { id: Int }?` meets `{ id: Int }` and `T - None` under
 * `T: Point?` is within `Point`.
 */
export function conditionNarrowed(
  checker: CheckerContext,
  condition: Condition,
  minus: Type,
): Condition {
  const rules = checker.typeRules;
  const kept = alternativesOf(condition).filter((alternative) => {
    const bound = typeBoundOf(alternative);
    return bound === undefined || !mustHold(isBelow(bound, minus, rules), 'fails');
  });
  return conditionChanged(
    eitherOf(kept, rules),
    (conjunction) =>
      conjunction.within === undefined
        ? conjunction
        : { ...conjunction, within: differenceOf(conjunction.within, minus, rules) },
    rules,
  );
}
