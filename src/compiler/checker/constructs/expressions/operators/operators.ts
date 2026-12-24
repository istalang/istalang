/**
 * Operator expressions (§10.2).
 *
 * - An operator's meaning (syntax/expressions/operators/index.ts) decides how it is checked.
 *   Arithmetic, negation, the orderings and `in` call functions
 *   (constructs/expressions/operators/operator-calls.ts); an ordering is `Bool` whatever
 *   `op_compare` returns, since lowering turns its int into the relation. `item in c` calls
 *   `includes(c, item)`, which gives a `Bool`, or a recorded value.
 * - An ordering's `op_compare` and a membership's `includes` are implicit calls, made at the right
 *   operand. A chain `a < b == c` is sugar for its links
 *   (checker/constructs/desugaring/chained-comparisons.ts).
 * - `==` and `!=` are built in (constructs/patterns/equality.ts). The left side's type is what the
 *   right one is expected to have, so `x == none` reads naturally. One whose sides' types fix its
 *   value is decided (constructs/expressions/operators/decided-conditions.ts).
 * - A comparison with a value of a recording type (resolution/choosing/members/recording-types.ts)
 *   calls the function that type declares instead, whatever it gives: the left operand's type
 *   decides, else the right's, the comparison then read from there, `18 < c` as `c > 18`. `!=` and
 *   `not in` call its `op_not` on what `==` and `in` recorded. Rejected: overloads taking the
 *   recorded value second, `(value: T, self: Expr<T>)` beside `(self: Expr<T>, value: T)`, which
 *   clash (5105), and one over `T | Expr<T>` on both sides, which infers no `T` from two recorded
 *   values.
 * - `and`, `or` and `not` are logic.ts's.
 * - `??` works on optionals (access/optionals.ts).
 * - An operator that calls a function gives it the type expected of its result, as a call does,
 *   joining the scope around it, while its operands settle on their own (`operandType`).
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { isImplicitOperator } from '../../../../syntax/expressions/operators/calling.ts';
import {
  type Comparison,
  isComparison,
  isComparisonOperator,
  mirrored,
} from '../../../../syntax/expressions/operators/comparisons.ts';
import {
  type BinaryMeaning,
  type BinaryOperatorOf,
  binaryOperators,
  unaryOperators,
} from '../../../../syntax/expressions/operators/index.ts';
import type { Binary, Unary } from '../../../../syntax/expressions/operators/nodes.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { implicitCall, implicitOperatorCall } from '../../../resolution/applying/implicit.ts';
import {
  isRecording,
  recordingCandidates,
} from '../../../resolution/choosing/members/recording-types.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { boolType, errorType, isPrimitive } from '../../../types/type/primitives.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import { checkNullish } from '../access/optionals.ts';
import { literalAt } from '../literals/literal-types.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { checkEquality } from './decided-conditions.ts';
import { checkLogic, checkNot } from './logic.ts';
import {
  applied,
  type Operand,
  operandType,
  resolveOperator,
  resolveRecorded,
  unaryApplied,
} from './operator-calls.ts';

type MembershipOperator = BinaryOperatorOf<'membership'>;

export function checkBinary(context: BodyContext, node: Binary, expected: Type | undefined): Type {
  if (isComparison(node)) {
    return checkComparison(context, node);
  }
  const { operator } = node;
  const { meaning }: { readonly meaning: BinaryMeaning } = binaryOperators[operator];
  if (meaning.kind === 'logic') {
    return checkLogic(context, node, { all: meaning.rightWhen, expected });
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
    return checkNot(context, node, expected);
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
 * `node`, a comparison: an equality, or its call made at its right operand, an ordering's
 * `op_compare` or `in`'s `includes`; or what the function of a side recording it gives. An operand
 * with no value stops it (constructs/expressions/stopped-operations.ts).
 */
function checkComparison(context: BodyContext, node: Comparison): Type {
  const { operator } = node;
  const left = { node: node.left, type: context.expression(node.left) };
  const byLeft = isComparisonOperator(operator) && isRecording(context.checker, left.type);
  const rightExpected = isImplicitOperator(operator) ? undefined : left.type;
  const right = {
    node: node.right,
    type: byLeft
      ? operandType(context, node.right, node)
      : context.expression(node.right, rightExpected),
  };
  const stopped = stoppedOperation(context, node, [left, right]);
  if (stopped !== undefined) {
    return stopped;
  }
  if (!isComparisonOperator(operator)) {
    return checkMembership(context, node, operator, [left, right]);
  }
  if (byLeft || isRecording(context.checker, right.type)) {
    const recorded = resolveRecorded(context, {
      site: node,
      operator: byLeft ? operator : mirrored[operator],
      operands: byLeft ? [left, right] : [right, left],
    });
    return operator === '!=' ? negated(context, node, recorded) : recorded;
  }
  if (!isImplicitOperator(operator)) {
    checkEquality(context, left, right, node);
    return boolType;
  }
  implicitOperatorCall(context, {
    node: node.right,
    span: node.span,
    operator,
    arguments: [left, right],
  });
  return boolType;
}

/** `x in c`: what `includes(c, x)` gives, a `Bool` or a recorded value; `not in`, `not` of it. */
function checkMembership(
  context: BodyContext,
  node: Comparison,
  operator: MembershipOperator,
  [item, container]: readonly [Operand, Operand],
): Type {
  const result = implicitOperatorCall(context, {
    node: node.right,
    span: node.span,
    operator,
    arguments: [container, item],
  });
  if (result === undefined || !isRecording(context.checker, result)) {
    if (result !== undefined) {
      expectBool(context, result, node.span);
    }
    return boolType;
  }
  return operator === 'not in' ? negated(context, node, result) : result;
}

/** `not` of `type`, what `node`, a `!=` or `not in`, recorded before negating it (§10.2). */
function negated(context: BodyContext, node: Comparison, type: Type): Type {
  if (type.kind === 'error') {
    return type;
  }
  if (!isRecording(context.checker, type)) {
    expectBool(context, type, node.span);
    return errorType;
  }
  const { recordedBy } = unaryOperators.not;
  const result = implicitCall(context, {
    node,
    role: 'not',
    operator: 'not',
    candidates: recordingCandidates(context.checker, type, recordedBy),
    arguments: [{ type, passing: 'value' }],
    failure: () => checkerDiagnostics.operatorTypes(node.span, 'not', [typeText(type)]),
  });
  return result ?? errorType;
}

/** A condition's or a membership's result must be a `Bool`. */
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
