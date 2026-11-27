/**
 * Decided conditions (§11.1): an `==`, `!=` or `is` whose outcome the types of its operands, or what
 * narrowing knows of them, already fix (constructs/patterns/equality.ts, and for `is` a pattern its
 * subject can't match, §11.3),
 * and an `if`'s condition built of them, whose ruled-out branch never runs, so it is neither
 * checked nor lowered. This is what lets a field loop's pass (§11.2), the body written out for one
 * field, skip the code another field's key selects, and the generic loop, its instantiations and
 * the body written out by hand agree.
 *
 * - Each comparison and `is` decides itself where it is checked, from its types or from the
 *   outcomes narrowing records for it, warning of it there: the one place a route is ruled out. A
 *   condition is decided by its outcomes, which `not`, `and` and `or` compose as they run
 *   (constructs/narrowing/ `decidedBy`), so `x and y` with `x` always false is false whatever `y`
 *   is.
 * - A bare `true` or `false` decides nothing: `if true:` is a block written as a branch, and
 *   nothing it holds is ruled out.
 * - A condition is read as checking checked it (constructs/narrowing/ `checkedCondition`), so
 *   `x is not P` decides as `not (x is P)`.
 * - `==` and `!=` with a side whose type is `None` test the other for `none`, as `is None` does,
 *   and teach it so where they hold and where they fail (proposal 19, Rule 2).
 */

import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { Comparison } from '../../../../syntax/expressions/operators/comparisons.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { NotedTest } from '../../../contexts/narrowing-facts.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { DecidedWording } from '../../../diagnostics/patterns.ts';
import { differenceOf, meetOf } from '../../../types/algebra/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { keyOwnerOfValue } from '../../../types/traits/fields/struct-keys.ts';
import { isPrimitive, noneType } from '../../../types/type/primitives.ts';
import { isWrittenLiteralOrNone } from '../../../types/written/written-literals.ts';
import { decidedBy } from '../../narrowing/index.ts';
import { type EqualitySide, equalityOf } from '../../patterns/equality.ts';

/**
 * Checks that `==` takes `left` and `right`, `comparison`'s sides
 * (constructs/patterns/equality.ts), reporting sides it doesn't take, and deciding it by their
 * types where they fix it, recording and warning of its value.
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
    return;
  }
  const value = decided === undefined ? undefined : decided === (operator === '==');
  // `else:` needs both operands written, so it drops no call.
  const operands = [left.node, right.node].filter((node) => node !== undefined);
  const proven = noneTestOf(context, comparison, [first, second]);
  noteTest(context, comparison, { proven, decided: value }, () =>
    operands.length === 2 ? writesElse(context, comparison, operands) : false,
  );
}

/**
 * What `comparison`, `==` or `!=` with a side whose type is `None`, proves of the other: holding
 * `none` where it says equal, its other values where it says unequal; undefined for another.
 */
function noneTestOf(
  context: BodyContext,
  comparison: Comparison,
  [first, second]: readonly [EqualitySide, EqualitySide],
): NotedTest['proven'] {
  const [tested, other] = isPrimitive(second.type, 'None') ? [first, second] : [second, first];
  if (!isPrimitive(other.type, 'None') || tested.node === undefined) {
    return undefined;
  }
  const rules = context.checker.typeRules;
  const none = meetOf(tested.type, noneType, rules);
  const present = differenceOf(tested.type, noneType, rules);
  const equal = comparison.operator === '==';
  return {
    subject: tested.node,
    proof: {
      whenTrue: { known: { type: equal ? none : present } },
      whenFalse: { type: equal ? present : none },
    },
  };
}

/**
 * Notes `noted` of `node`, a comparison or `is`, just checked (narrowing's `recordTest`); where it
 * always has one value, by its operands' types or by what narrowing proved of them, records that
 * and warns of it there, always true suggesting `else:` where `elseInstead` says that drops nothing
 * (`writesElse`). What a test leaves never running is decided here alone, and warned of.
 */
export function noteTest(
  context: BodyContext,
  node: Expression,
  noted: NotedTest,
  elseInstead: () => boolean,
): void {
  const outcomes = context.narrowing.recordTest(node, noted);
  // Its types decide it wherever it stands, an unreachable route too; else what narrowing proved.
  const decided = noted.decided ?? decidedBy(outcomes);
  if (decided === undefined) {
    return;
  }
  context.decisions.decide(node, decided);
  context.report(
    checkerDiagnostics.decidedCondition(node.span, decidedWording(decided, elseInstead)),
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
