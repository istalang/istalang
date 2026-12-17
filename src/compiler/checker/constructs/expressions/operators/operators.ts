/**
 * Operator expressions (§10.2).
 *
 * - An operator's meaning (syntax/expressions/operators/index.ts) decides how it is checked.
 *   Arithmetic, negation, the orderings and `in` call functions
 *   (constructs/expressions/operators/operator-calls.ts); an ordering is `Bool` whatever
 *   `op_compare` returns, since lowering turns its int into the relation. `item in c` calls
 *   `includes(c, item)`, which must give a `Bool`.
 * - An ordering's `op_compare` and a membership's `includes` are implicit calls, made at the right
 *   operand. A chain `a < b == c` is sugar for its links
 *   (checker/constructs/desugaring/chained-comparisons.ts).
 * - `==` and `!=` are built in for every type and can't be overloaded
 *   (constructs/patterns/equality.ts). The left side's type is what the right one is expected to
 *   have, so `x == none` reads naturally. One whose sides' types fix its value is decided
 *   (constructs/expressions/operators/decided-conditions.ts).
 * - `and`, `or` and `not` take and give `Bool`; they short-circuit, so they are never calls. The
 *   right side of `and` runs where its left holds, of `or` where it fails, and each reads the
 *   facts that teaches (proposal 19, Rule 2): its outcomes are its sides' composed.
 * - `??` works on optionals (access/optionals.ts).
 * - An operator that calls a function gives it the type expected of its result, as a call does,
 *   joining the scope around it, while its operands settle on their own (`operandType`).
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { isImplicitOperator } from '../../../../syntax/expressions/operators/calling.ts';
import {
  type Comparison,
  isComparison,
} from '../../../../syntax/expressions/operators/comparisons.ts';
import {
  type BinaryMeaning,
  binaryOperators,
} from '../../../../syntax/expressions/operators/index.ts';
import type { Binary, Unary } from '../../../../syntax/expressions/operators/nodes.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { implicitOperatorCall } from '../../../resolution/applying/implicit.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, isPrimitive } from '../../../types/type/primitives.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import { checkedCondition } from '../../narrowing/index.ts';
import { checkNullish } from '../access/optionals.ts';
import { literalAt } from '../literals/literal-types.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { checkEquality } from './decided-conditions.ts';
import { applied, type Operand, resolveOperator, unaryApplied } from './operator-calls.ts';

export function checkBinary(context: BodyContext, node: Binary, expected: Type | undefined): Type {
  if (isComparison(node)) {
    return checkComparison(context, node);
  }
  const { operator } = node;
  const { meaning }: { readonly meaning: BinaryMeaning } = binaryOperators[operator];
  if (meaning.kind === 'logic') {
    checkLogic(context, node, operator === 'and');
    return boolType;
  }
  if (meaning.kind === 'coalesce') {
    return checkNullish(context, node, expected);
  }
  if (meaning.kind !== 'call') {
    unreachable(`'${operator}' is a comparison; isComparison should have matched it.`);
  }
  const operands = operandsOf(context, node);
  return (
    stoppedOperation(context, node, operands) ??
    resolveOperator(context, {
      site: node,
      operator: applied(operator, meaning),
      operands,
      expected,
    })
  );
}

export function checkUnary(context: BodyContext, node: Unary, expected?: Type): Type {
  if (node.operator === 'not') {
    const { narrowing } = context;
    const operand = narrowing.outcomes(node.operand, () => context.expect(node.operand, boolType));
    narrowing.recordOutcomes(node, { whenTrue: operand.whenFalse, whenFalse: operand.whenTrue });
    context.decisions.testAs(node, checkedCondition(node.operand, context.sugars), true);
    return boolType;
  }
  const operands = [{ node: node.operand, type: operandType(context, node.operand, node) }];
  const type =
    stoppedOperation(context, node, operands) ??
    resolveOperator(context, {
      site: node,
      operator: unaryApplied(node.operator),
      operands,
      expected,
    });
  const written = writtenLiteral(node);
  return written === undefined ? type : literalAt(context, node, written.value, expected);
}

/**
 * `node`, `and` where `all`, else `or`: its right side checked where its left decides nothing yet,
 * and its outcomes noted: holding where both hold, for `and`, failing where either fails.
 */
function checkLogic(context: BodyContext, node: Binary, all: boolean): void {
  const { narrowing } = context;
  const outcomesOf = (side: Expression) =>
    narrowing.outcomes(side, () => context.expect(side, boolType));
  const left = outcomesOf(node.left);
  const right = narrowing.within(all ? left.whenTrue : left.whenFalse, () =>
    outcomesOf(node.right),
  );
  narrowing.recordOutcomes(
    node,
    all
      ? { whenTrue: right.whenTrue, whenFalse: narrowing.join([left.whenFalse, right.whenFalse]) }
      : { whenTrue: narrowing.join([left.whenTrue, right.whenTrue]), whenFalse: right.whenFalse },
  );
  context.decisions.testJoined(
    node,
    [checkedCondition(node.left, context.sugars), checkedCondition(node.right, context.sugars)],
    all,
  );
}

/**
 * `node`, a comparison: an equality, or its call made at its right operand, an ordering's
 * `op_compare` or `in`'s `includes`; an operand with no value stops it
 * (constructs/expressions/stopped-operations.ts).
 */
function checkComparison(context: BodyContext, node: Comparison): Type {
  const { operator } = node;
  const left = { node: node.left, type: context.expression(node.left) };
  const rightExpected = isImplicitOperator(operator) ? undefined : left.type;
  const right = { node: node.right, type: context.expression(node.right, rightExpected) };
  const stopped = stoppedOperation(context, node, [left, right]);
  if (stopped !== undefined) {
    return stopped;
  }
  if (!isImplicitOperator(operator)) {
    checkEquality(context, left, right, node);
    return boolType;
  }
  const membership = binaryOperators[operator].meaning.kind === 'membership';
  const result = implicitOperatorCall(context, {
    node: node.right,
    span: node.span,
    operator,
    arguments: membership ? [right, left] : [left, right],
  });
  if (membership && result !== undefined) {
    expectBool(context, result, node.span);
  }
  return boolType;
}

/** `includes` must give a `Bool`, since `in` is one. */
function expectBool(context: BodyContext, result: Type, span: AnchoredSpan): void {
  if (result.kind !== 'error' && !isPrimitive(result, 'Bool')) {
    context.report(checkerDiagnostics.typeMismatch(span, 'Bool', typeText(result)));
  }
}

function operandsOf(context: BodyContext, node: Binary): readonly Operand[] {
  return [node.left, node.right].map((operand) => ({
    node: operand,
    type: operandType(context, operand, node),
  }));
}

/**
 * An operand of `operation`, read settled: checked with no scope current, what it still holds open
 * settled now as a choice made now at `operation`, which chooses by it, as a local's by its uses, so
 * the operator it calls can be chosen (`add(twice(x), x)`, 5380), while the call the operator is
 * joins the scope around it (wiring/body/scopes/scope-protocol.ts).
 */
function operandType(context: BodyContext, operand: Expression, operation: Expression): Type {
  return context.scopes.choosing(context.placeType(operand), operation);
}
