/**
 * What a type is known to meet once a test took a type out of it (proposal 22 Rule 3, decisions
 * 25 and 35): a union condition narrowed alternative by alternative, `known`'s difference entry
 * (./known.ts). An alternative holding only values of what was taken out goes: one within a type
 * below it, or one implying the traits of an `any` taken out, as a shape alternative implies the
 * field a literal test on it ruled out (`S - any({ kind: "rect" })`).
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { differenceOf } from '../../algebra/index.ts';
import { isBelow } from '../../algebra/questions.ts';
import {
  alternativesOf,
  conditionChanged,
  conditionOf,
  eitherOf,
} from '../../conditions/condition/index.ts';
import { implies } from '../../conditions/implication.ts';
import { typeBoundOf } from '../../conditions/reading/guarantees.ts';
import { constraintOn } from '../../parts/substitution.ts';
import { mustHold } from '../../type/answers.ts';
import type { Condition } from '../../type/conditions/conditions.ts';
import type { AnyType, Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { rootImplying } from './implying.ts';

/** What `type`, an `any` that `self` stands for, asks: each of its traits on `self`. */
export function anyCondition(type: AnyType, self: Type, rules: TypeRules): Condition {
  return conditionOf(
    [{ traits: type.constraints.map((constraint) => constraintOn(constraint, self, rules)) }],
    rules,
  );
}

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
  const traitsTakenOut = minus.kind === 'any' ? anyCondition(minus, minus, rules) : undefined;
  const implying = rootImplying(checker);
  const takenOut = (alternative: Condition) => {
    const bound = typeBoundOf(alternative);
    if (bound !== undefined) {
      return mustHold(isBelow(bound, minus, rules), 'fails');
    }
    return traitsTakenOut !== undefined && implies(alternative, traitsTakenOut, implying);
  };
  const kept = alternativesOf(condition).filter((alternative) => !takenOut(alternative));
  return conditionChanged(
    eitherOf(kept, rules),
    (conjunction) =>
      conjunction.within === undefined
        ? conjunction
        : { ...conjunction, within: differenceOf(conjunction.within, minus, rules) },
    rules,
  );
}
