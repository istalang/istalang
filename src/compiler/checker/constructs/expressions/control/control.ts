/**
 * `if` as an expression (§10.1): its branches agree on its type
 * (constructs/expressions/control/branches.ts). An `if` without `else` produces nothing: written as
 * a statement, it runs its bodies for what they do, their values dropped as a loop's body drops
 * its own (§11.1); as an operand, where a value was asked of it, its branches must be `Unit`.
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
import type { Block } from '../../../../syntax/statements/index.ts';
import type { BodyContext, Standing } from '../../../contexts/body/body-context.ts';
import type { Facts, Outcomes } from '../../../contexts/narrowing-facts.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { fitsAsIs } from '../../../types/fitting/as-is.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, unitType } from '../../../types/type/primitives.ts';
import { checkedCondition, decidedBy } from '../../narrowing/index.ts';
import { Branches } from './branches.ts';

export function checkIf(
  context: BodyContext,
  node: If,
  expected: Type | undefined,
  standing: Standing,
): Type {
  const branches = new Branches(context, node, expected);
  const elseBody = node.elseClause?.body;
  const dropsValues = elseBody === undefined && standing === 'statement';
  const { failing, decidedTrue } = checkBranches(context, node, (body, from) => {
    if (dropsValues) {
      branches.run(body, from);
    } else {
      branches.add(body, from);
    }
  });
  if (decidedTrue) {
    if (elseBody !== undefined) {
      context.decisions.decide(elseBody, false);
    }
  } else if (elseBody === undefined) {
    // Where every condition fails, nothing runs.
    branches.passBy(failing);
  } else {
    branches.add(elseBody, failing);
  }
  branches.join();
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
 * Checks `node`'s conditions and the bodies they may run (`checkBody`), each where it is reached:
 * what reaches past the last condition, and whether one always holds.
 */
function checkBranches(
  context: BodyContext,
  node: If,
  checkBody: (body: Block, from: Facts) => void,
): { readonly failing: Facts; readonly decidedTrue: boolean } {
  const { narrowing } = context;
  let decidedTrue = false;
  // What reaches the next condition: what every condition before it teaches where it fails.
  let failing = narrowing.current;
  for (const branch of node.branches) {
    const checked: CheckedCondition | undefined = decidedTrue
      ? undefined
      : narrowing.within(failing, () => checkCondition(context, branch.condition));
    if (checked === undefined || checked.decided === false) {
      context.decisions.decide(branch.body, false);
    } else {
      checkBody(branch.body, checked.outcomes.whenTrue);
    }
    failing = checked?.outcomes.whenFalse ?? failing;
    decidedTrue ||= checked?.decided === true;
  }
  return { failing, decidedTrue };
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
  const checked = checkedCondition(condition, context.sugars);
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
