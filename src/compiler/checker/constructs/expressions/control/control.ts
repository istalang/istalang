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
 * `else`, what the earlier ones teach where they fail (proposal 19, Rule 2). What follows the `if`
 * holds where any branch that completes ends, or where every condition fails when it has no
 * `else`.
 */

import type { If } from '../../../../syntax/expressions/control/index.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { Facts, Outcomes } from '../../../contexts/narrowing-facts.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { fitsAsIs } from '../../../types/fitting/as-is.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, unitType } from '../../../types/type/primitives.ts';
import { checkedCondition, decidedBy } from '../../narrowing/index.ts';
import { Branches } from './branches.ts';

export function checkIf(context: BodyContext, node: If, expected: Type | undefined): Type {
  const { narrowing } = context;
  const branches = new Branches(context, node, expected);
  const { ends, failing, decidedTrue } = checkBranches(context, node, branches);
  const elseBody = node.elseClause?.body;
  if (decidedTrue) {
    if (elseBody !== undefined) {
      context.decisions.ruleOut(elseBody);
    }
  } else {
    // Where every condition fails, the `else` runs, or nothing does.
    const elseEnd =
      elseBody === undefined ? failing : narrowing.flow(failing, () => branches.add(elseBody)).end;
    ends.push(elseEnd);
  }
  narrowing.advance(narrowing.join(ends));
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
 * Checks `node`'s conditions and the bodies they may run, each where it is reached: the facts where
 * each body that runs ends, what reaches past the last condition, and whether one always holds.
 */
function checkBranches(
  context: BodyContext,
  node: If,
  branches: Branches,
): { readonly ends: Facts[]; readonly failing: Facts; readonly decidedTrue: boolean } {
  const { narrowing } = context;
  let decidedTrue = false;
  // What reaches the next condition: what every condition before it teaches where it fails.
  let failing = narrowing.current;
  const ends: Facts[] = [];
  for (const branch of node.branches) {
    const checked: CheckedCondition | undefined = decidedTrue
      ? undefined
      : narrowing.within(failing, () => checkCondition(context, branch.condition));
    if (checked === undefined || checked.decided === false) {
      context.decisions.ruleOut(branch.body);
    } else {
      ends.push(narrowing.flow(checked.outcomes.whenTrue, () => branches.add(branch.body)).end);
    }
    failing = checked?.outcomes.whenFalse ?? failing;
    decidedTrue ||= checked?.decided === true;
  }
  return { ends, failing, decidedTrue };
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
  const decided = decidedBy(outcomes);
  const checked = checkedCondition(condition, (node) => context.sugars.coreOf(node));
  if (checked !== condition) {
    context.decisions.testAs(condition, checked, false);
  }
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
