/**
 * Conditions decided by types (§11.1): an `==`, `!=` or `is` whose outcome the types of its operands
 * already fix (resolution/calls/equality.ts, and for `is` a pattern its subject can't match, §11.3),
 * and an `if`'s condition built of them, whose ruled-out branch never runs, so it is neither
 * checked nor lowered. This is what lets a field loop's pass (§11.2), the body written out for one
 * field, skip the code another field's key selects, and the generic loop, its instantiations and
 * the body written out by hand agree.
 *
 * - Each comparison and `is` decides itself where it is checked, recording its value and warning
 *   of it there, at the one place the types fix it; a condition combines what its parts decided:
 *   `not`, and `and` and `or` as they run, so `false and x` is false whatever `x` is.
 * - A bare `true` or `false` decides nothing: `if true:` is a block written as a branch, and
 *   nothing it holds is ruled out.
 * - Nothing narrows: an undecided condition leaves its operands' types as they are.
 */

import type { Comparison } from '../../../../syntax/expressions/comparisons.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { type EqualitySide, equalityOf } from '../../../resolution/calls/equality.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { keyOwnerOfValue } from '../../../types/traits/struct-keys.ts';

/** The value `condition` always has, by its operands' types; undefined when they don't fix it. */
export function decidedValue(context: BodyContext, condition: Expression): boolean | undefined {
  switch (condition.kind) {
    case 'Parenthesized':
      return decidedValue(context, condition.expression);
    case 'Unary': {
      const operand =
        condition.operator === 'not' ? decidedValue(context, condition.operand) : undefined;
      return operand === undefined ? undefined : !operand;
    }
    case 'Binary':
      return condition.operator === 'and' || condition.operator === 'or'
        ? decidedLogic(context, condition)
        : context.decisions.decidedAt(condition);
    case 'Is':
      return context.decisions.decidedAt(condition);
    default:
      return undefined;
  }
}

/**
 * Checks that `==` takes `left` and `right`, `comparison`'s sides (resolution/calls/equality.ts),
 * reporting sides it doesn't take, and deciding it by their types where they fix it, recording and
 * warning of its value.
 */
export function checkEquality(
  context: BodyContext,
  left: EqualitySide,
  right: EqualitySide,
  comparison: Comparison,
): void {
  // Whether `==` takes its sides is chosen now, what a local's uses still decide of them settled
  // first (proposal 21, Rule 2).
  const settled = (side: EqualitySide) => ({
    ...side,
    type: context.locals.settledNow(side.type, comparison),
  });
  const [first, second] = [settled(left), settled(right)];
  const { taken, decided } = equalityOf(context, first, second);
  for (const [side, other] of [
    [first, second],
    [second, first],
  ] as const) {
    if (side.node !== undefined && other.node !== undefined) {
      context.recordKey(side.node, keyOwnerOfValue(context, other.node));
    }
  }
  const { span, operator } = comparison;
  if (!taken) {
    const types = [typeText(first.type), typeText(second.type)];
    context.report(checkerDiagnostics.operatorTypes(span, operator, types));
  } else if (decided !== undefined) {
    decideComparison(context, comparison, decided === (operator === '=='));
  }
}

/** Records that `node`, a comparison or `is`, always has `value`, and warns of it there. */
export function decideComparison(context: BodyContext, node: Expression, value: boolean): void {
  context.decisions.decide(node, value);
  context.report(checkerDiagnostics.decidedCondition(node.span, value));
}

function decidedLogic(
  context: BodyContext,
  node: Extract<Expression, { kind: 'Binary' }>,
): boolean | undefined {
  const left = decidedValue(context, node.left);
  const right = decidedValue(context, node.right);
  const deciding = node.operator === 'or';
  if (left === deciding || right === deciding) {
    return deciding;
  }
  return left === undefined || right === undefined ? undefined : !deciding;
}
