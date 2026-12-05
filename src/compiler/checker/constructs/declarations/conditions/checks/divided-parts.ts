/**
 * `in` and `exactly` beside `or` (proposal 22, decision 34): each stands for one type, which a
 * union condition doesn't, so one some distributed alternative lacks is refused. It is judged on
 * the alternatives as the constructor distributes them, not as written, so `(in S and A) or (in S
 * and B)` keeps `in S` as `in S and (A or B)` does.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { ConditionPartNode } from '../../../../../syntax/types/conditions.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { distributedOf } from '../../../../types/conditions/reading/distributed.ts';
import { sameNormalForm } from '../../../../types/identity/identity.ts';
import type { Condition, ConditionPart } from '../../../../types/type/conditions/conditions.ts';

/** Each part of a written condition, read once. */
export type ResolvedParts = ReadonlyMap<ConditionPartNode, readonly ConditionPart[]>;

/** Reports the first `in` or `exactly` of `parts` some alternative of `condition` lacks. */
export function refuseDividedOneTypes(
  checker: CheckerContext,
  module: ModuleId,
  parts: ResolvedParts,
  condition: Condition,
): void {
  const lacking = (part: ConditionPart, relation: 'memberOf' | 'exactly') => {
    const one = 'alternatives' in part ? undefined : part[relation];
    return (
      one !== undefined &&
      distributedOf(condition).some((alternative) => {
        const kept = alternative[relation];
        return kept === undefined || !sameNormalForm(kept, one);
      })
    );
  };
  const divided = [...parts].find(
    ([node, resolved]) =>
      (node.relation === 'in' || node.relation === 'exactly') &&
      resolved.some((part) => lacking(part, node.relation === 'in' ? 'memberOf' : 'exactly')),
  )?.[0];
  if (divided?.relation !== undefined) {
    checker.report(module, checkerDiagnostics.alternativeOfOneType(divided.span, divided.relation));
  }
}
