/**
 * Which types a type parameter admits while its call is settled
 * (types/inference/settling/settle.ts, rule 2): one member of its union (`in`, §8.1), meeting each
 * of its trait bounds that names no other type parameter, which settling can't judge before those
 * are settled. Whether a type meets a trait bound is the caller's to say, within the search it is
 * asked in (../conformance.ts).
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { type Failure, isFailure } from '../../../contexts/goals.ts';
import type { Witness } from '../../../surface/calls/resolved-call.ts';
import { guaranteedBy } from '../../../types/conditions/reading/guarantees.ts';
import { isOneMember } from '../../../types/fitting/member-arguments.ts';
import type { Admits } from '../../../types/inference/complete.ts';
import { substituteTraitBound } from '../../../types/parts/substitution.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';

/** What a type parameter admits, `meets` saying whether a type meets a trait bound. */
export function admitting(
  checker: Pick<CheckerContext, 'conditionOf' | 'fitting' | 'typeRules'>,
  meets: (type: Type, traitBound: TraitBound) => readonly Witness[] | Failure,
): Admits {
  return (parameter, type) => {
    const { memberOf: union, traits } = guaranteedBy(checker.conditionOf(parameter));
    const own = new Map([[parameter, type]]);
    return (
      (union === undefined || isOneMember(union, type, checker.fitting)) &&
      traits.every(
        (traitBound) =>
          traitBound.arguments.some((argument) =>
            openKeysIn(argument).some((key) => key !== parameter),
          ) || !isFailure(meets(type, substituteTraitBound(traitBound, own, checker.typeRules))),
      )
    );
  };
}
