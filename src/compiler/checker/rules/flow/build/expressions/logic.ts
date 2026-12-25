/**
 * `and`, `or` and `not` (§10.2).
 *
 * - On a `Bool` they are the language's own: `and` goes on to its right side where its left is true,
 *   `or` where it is false, and gives that side's value there, which may be a recorded one.
 * - On a recorded value each is the call checking resolved, `and` and `or` computing both sides.
 * - A left side that may be either is tested for which it is: a `Bool` as the language's own, else
 *   the call. Both ways reach one right side, built once, which tests the left again to give its
 *   value or call the function.
 */

import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type { Binary, Unary } from '../../../../../syntax/expressions/operators/nodes.ts';
import type { ResolvedCall } from '../../../../surface/calls/resolved-call.ts';
import type { BlockId, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { differenceOf } from '../../../../types/algebra/index.ts';
import type { Type } from '../../../../types/type/index.ts';
import { boolType } from '../../../../types/type/primitives.ts';
import type { FlowBuilder } from '../builder/flow-builder.ts';
import { resolvedCall } from '../implicit-calls.ts';
import { readAlong } from '../parts.ts';

export function logicFlow(builder: FlowBuilder, node: Binary, rightWhen: boolean): ValueId {
  const call = builder.body.resolved.get(node);
  if (call !== undefined) {
    return recordedLogic(builder, node, call, rightWhen);
  }
  const left = builder.expression(node.left);
  const result = builder.temporaryOf(node);
  const end = shortCut(builder, node, { flag: left, result, rightWhen });
  given(builder, node, result, builder.expression(node.right));
  builder.continueIn(end);
  return result;
}

/** `not x`. */
export function notFlow(builder: FlowBuilder, node: Unary): ValueId {
  const call = builder.body.resolved.get(node);
  if (call === undefined) {
    const operand = builder.expression(node.operand);
    return builder.compute(builder.temporaryOf(node), node, { kind: 'not' }, [operand]);
  }
  const operand = builder.unfitted(node.operand);
  const result = builder.temporaryOf(node);
  const negated = (value: ValueId) =>
    resolvedCall(builder, call, { site: node, passed: [builder.fit(node.operand, value)] });
  const either = eitherIn(builder, operand);
  if (either === undefined) {
    given(builder, node, result, negated(operand));
    return result;
  }
  const end = builder.newBlock();
  const flag = whereFlag(builder, node.operand, either);
  const negatedFlag = builder.temporary(node, boolType);
  given(builder, node, result, builder.compute(negatedFlag, node, { kind: 'not' }, [flag]));
  builder.end({ kind: 'goto', to: end });
  builder.resumeIn(either.recorded);
  given(builder, node, result, negated(readAs(builder, node.operand, either, either.recordedType)));
  builder.continueIn(end);
  return result;
}

/** `and` or `or` whose left side is, or may be, a recorded value, its function `call`. */
function recordedLogic(
  builder: FlowBuilder,
  node: Binary,
  call: ResolvedCall,
  rightWhen: boolean,
): ValueId {
  const left = builder.unfitted(node.left);
  const result = builder.temporaryOf(node);
  const either = eitherIn(builder, left);
  if (either === undefined) {
    const recorded = builder.fit(node.left, left);
    const right = builder.expression(node.right);
    return resolvedCall(builder, call, { site: node, passed: [recorded, right], into: result });
  }
  const flag = whereFlag(builder, node.left, either);
  const end = shortCut(builder, node, { flag, result, rightWhen });
  builder.continueIn(either.recorded);
  const right = builder.unfitted(node.right);
  const again = eitherIn(builder, left) ?? either;
  builder.resumeIn(again.flag);
  given(builder, node, result, right);
  builder.end({ kind: 'goto', to: end });
  builder.resumeIn(again.recorded);
  const recorded = builder.fit(node.left, readAs(builder, node.left, again, again.recordedType));
  const passed = [recorded, builder.fit(node.right, right)];
  given(builder, node, result, resolvedCall(builder, call, { site: node, passed }));
  builder.continueIn(end);
  return result;
}

/**
 * Gives `result` the value `flag` has where `and` or `or` stops at it, and goes on where it doesn't:
 * the block past the whole, which the right side's value goes on to as well.
 */
function shortCut(
  builder: FlowBuilder,
  node: Binary,
  { flag, result, rightWhen }: { flag: ValueId; result: ValueId; rightWhen: boolean },
): BlockId {
  given(builder, node, result, flag);
  const [whenTrue, whenFalse] = builder.branch({ kind: 'condition', value: flag }) as [
    BlockId,
    BlockId,
  ];
  builder.resumeIn(rightWhen ? whenTrue : whenFalse);
  return rightWhen ? whenFalse : whenTrue;
}

/** `value` given as `node`'s, put into the union `node` gives where it gives one. */
function given(builder: FlowBuilder, node: Binary | Unary, result: ValueId, value: ValueId): void {
  const from = builder.fittedTo(node, value, builder.valueOf(result).type);
  builder.emit({ op: 'copy', site: node, into: result, from, fit: undefined });
}

/** A value that is a `Bool` or a recorded one, tested for which: the block going on for each. */
interface Either {
  readonly value: ValueId;
  readonly union: Type;
  readonly recordedType: Type;
  readonly flag: BlockId;
  readonly recorded: BlockId;
}

/** `value` tested for being a `Bool`; undefined where its type says it is always recorded. */
function eitherIn(builder: FlowBuilder, value: ValueId): Either | undefined {
  const { type: union } = builder.valueOf(value);
  if (union?.kind !== 'union') {
    return undefined;
  }
  const test = { kind: 'member', union, members: [boolType] } as const;
  const [flag, recorded] = builder.branch({ kind: 'is', value, test }) as [BlockId, BlockId];
  const recordedType = differenceOf(union, boolType, builder.inputs.checker.typeRules);
  return { value, union, recordedType, flag, recorded };
}

/** Goes on where `either`, `side`'s value, is a `Bool`: that `Bool`. */
function whereFlag(builder: FlowBuilder, side: Expression, either: Either): ValueId {
  builder.resumeIn(either.flag);
  return readAs(builder, side, either, boolType);
}

/** `either`, `side`'s value, read as the `member` it was tested to hold. */
function readAs(builder: FlowBuilder, side: Expression, either: Either, member: Type): ValueId {
  return readAlong(builder, either.value, [{ kind: 'member', union: either.union, member }], side);
}
