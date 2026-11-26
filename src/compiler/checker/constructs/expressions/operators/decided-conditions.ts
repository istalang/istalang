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
 * - A condition is read as checking checked it (rules/narrowing/ `checkedCondition`), so
 *   `x is not P` decides as `not (x is P)`.
 * - `==` and `!=` with a side whose type is `None` test the other for `none`, as `is None` does,
 *   and teach it so where they hold and where they fail (proposal 19, Rule 2).
 */

import type { Comparison } from '../../../../syntax/expressions/comparisons.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/readings.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { DecidedWording } from '../../../diagnostics/patterns.ts';
import { type EqualitySide, equalityOf } from '../../../resolution/calls/equality.ts';
import { checkedCondition } from '../../../rules/narrowing/index.ts';
import { differenceOf, meetOf } from '../../../types/algebra/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { keyOwnerOfValue } from '../../../types/traits/struct-keys.ts';
import { isPrimitive, noneType } from '../../../types/type/primitives.ts';
import { isWrittenLiteralOrNone } from '../../../types/written/written-literals.ts';

/** The value `condition` always has, by its operands' types; undefined when they don't fix it. */
export function decidedValue(context: BodyContext, written: Expression): boolean | undefined {
  const condition = checkedCondition(written, (node) => context.sugars.coreOf(node));
  switch (condition.kind) {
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
    // `else:` needs both operands written, so it drops no call.
    const operands = [left.node, right.node].filter((node) => node !== undefined);
    decideComparison(context, comparison, decided === (operator === '=='), () =>
      operands.length === 2 ? writesElse(context, comparison, operands) : false,
    );
  }
  if (taken) {
    noteNoneTest(context, comparison, [first, second]);
  }
}

/**
 * Notes what `comparison`, `==` or `!=` with a side whose type is `None`, teaches of the other:
 * holding `none` where it says equal, its other values where it says unequal.
 */
function noteNoneTest(
  context: BodyContext,
  comparison: Comparison,
  [first, second]: readonly [EqualitySide, EqualitySide],
): void {
  const [tested, other] = isPrimitive(second.type, 'None') ? [first, second] : [second, first];
  if (!isPrimitive(other.type, 'None') || tested.node === undefined) {
    return;
  }
  const rules = context.checker.typeRules;
  const none = meetOf(tested.type, noneType, rules);
  const present = differenceOf(tested.type, noneType, rules);
  const equal = comparison.operator === '==';
  context.narrowing.recordTest(comparison, tested.node, {
    whenTrue: { known: { type: equal ? none : present } },
    whenFalse: { type: equal ? present : none },
  });
}

/**
 * Records that `node`, a comparison or `is`, always has `value`, and warns of it there; always
 * true, suggesting `else:` where `elseInstead` says that drops nothing (`writesElse`).
 */
export function decideComparison(
  context: BodyContext,
  node: Expression,
  value: boolean,
  elseInstead: () => boolean,
): void {
  context.decisions.decide(node, value);
  context.report(
    checkerDiagnostics.decidedCondition(node.span, decidedWording(value, elseInstead)),
  );
}

/** How a test decided to `value` is warned of, suggesting `else:` where `elseInstead` says. */
export function decidedWording(value: boolean, elseInstead: () => boolean): DecidedWording {
  if (!value) {
    return 'alwaysFalse';
  }
  return elseInstead() ? 'elseInstead' : 'alwaysTrue';
}

/**
 * Whether `test`, as written, of `operands`, always true, may be written `else:` instead (proposal
 * 19, Rule 4): it is the whole condition of the last `elif` of a chain with no `else`, and its
 * operands are stable values and literals, so dropping it drops no call.
 */
export function writesElse(
  context: BodyContext,
  test: Expression,
  operands: readonly Expression[],
): boolean {
  const stable = (operand: Expression) =>
    isWrittenLiteralOrNone(unparenthesized(operand)) || context.narrowing.isStable(operand);
  if (!operands.every(stable)) {
    return false;
  }
  const holders = context.checker.inputs
    .holdersOf(context.module, test)
    .filter((holder) => holder !== test && holder.kind !== 'Parenthesized');
  const [branch, chain] = holders;
  return (
    branch?.kind === 'ConditionalBranch' &&
    chain?.kind === 'If' &&
    chain.elseClause === undefined &&
    chain.branches.length > 1 &&
    chain.branches.at(-1) === branch
  );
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
