/**
 * `if` as an expression (§10.1): its branches agree on its type
 * (constructs/expressions/control/branches.ts). An `if` without `else` produces nothing, so its
 * branches must be `Unit`.
 *
 * A condition its operands' types decide (constructs/expressions/operators/decided-conditions.ts)
 * rules out the branch that never runs: its own when always false, every one after it when always
 * true. A branch ruled out is neither checked nor lowered, and doesn't take part in the `if`'s
 * type.
 *
 * Each branch reads what its condition teaches where it holds, and each later condition, and the
 * `else`, what the earlier ones teach where they fail (proposal 19, Rule 2).
 */

import type { Expression, If } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import type { Outcomes } from '../../../contexts/narrowing.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { fitsAsIs } from '../../../types/fitting/as-is.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, unitType } from '../../../types/type/primitives.ts';
import { decidedValue } from '../operators/decided-conditions.ts';
import { Branches } from './branches.ts';

export function checkIf(context: BodyContext, node: If, expected: Type | undefined): Type {
  const { narrowing } = context;
  const branches = new Branches(context, node, expected);
  let decidedTrue = false;
  // What reaches the next condition: what every condition before it teaches where it fails.
  let failing = narrowing.current;
  for (const branch of node.branches) {
    const checked: CheckedCondition | undefined = decidedTrue
      ? undefined
      : narrowing.within(failing, () => checkCondition(context, branch.condition));
    if (checked === undefined || checked.decided === false) {
      context.decisions.ruleOut(branch.body);
    } else {
      narrowing.within(checked.outcomes.whenTrue, () => branches.add(branch.body));
    }
    failing = checked?.outcomes.whenFalse ?? failing;
    decidedTrue ||= checked?.decided === true;
  }
  const elseBody = node.elseClause?.body;
  if (elseBody !== undefined && decidedTrue) {
    context.decisions.ruleOut(elseBody);
  } else if (elseBody !== undefined) {
    narrowing.within(failing, () => branches.add(elseBody));
  }
  if (elseBody !== undefined) {
    return branches.agreedType();
  }
  for (const { type, span } of branches.produced) {
    if (!fitsAsIs(type, unitType, context.checker.fitting)) {
      context.report(checkerDiagnostics.ifWithoutElse(span, typeText(type)));
    }
  }
  return unitType;
}

/**
 * Checks `condition`, recording the value its operands' types fix, if any, and gives what it teaches;
 * the comparison or `is` deciding it warned of it where it stands
 * (constructs/expressions/operators/decided-conditions.ts).
 */
function checkCondition(context: BodyContext, condition: Expression): CheckedCondition {
  const outcomes = context.narrowing.outcomes(condition, () =>
    context.expectSettled(condition, boolType),
  );
  const decided = decidedValue(context, condition);
  if (decided !== undefined) {
    context.decisions.decide(condition, decided);
  }
  return { decided, outcomes };
}

/** A condition as checked: the value its operands' types fix, if any, and what it teaches. */
interface CheckedCondition {
  readonly decided: boolean | undefined;
  readonly outcomes: Outcomes;
}
