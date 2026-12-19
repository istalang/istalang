/**
 * The one place lowering writes a `call` instruction (docs/arch/definition.md, "Decisions"): to a
 * function-table entry or a function value, with each argument a value or a place passed by `&`;
 * and a primitive operation, written inline, never a call. A resolved call binds its parameters
 * first (emit-call.ts).
 */

import type { Argument, Callee } from '../../../definition/instructions/calls.ts';
import type { PrimitiveOp } from '../../../definition/instructions/primitive-ops.ts';
import type { Register } from '../../../definition/operands.ts';
import type { FunctionId } from '../../../definition/table-ids.ts';
import type { TypeReference } from '../../../definition/tables/types.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';

/** A call to write: where it is written, what it calls, and its arguments. */
interface CallToEmit {
  readonly span: AnchoredSpan;
  /** A function-table entry, or a callee as the Definition writes it. */
  readonly callee: FunctionId | Callee;
  /** Each argument: a register, passed by value, or an argument as the Definition writes it. */
  readonly arguments: readonly (Register | Argument)[];
}

/** A primitive operation to write inline: where it is written, which, and its operands. */
interface PrimitiveToEmit {
  readonly span: AnchoredSpan;
  readonly op: PrimitiveOp;
  readonly operands: readonly Register[];
}

/** Writes `call`, giving a value of `result`; `dst` holds it. */
export function emitCall(
  context: CodeContext,
  call: CallToEmit,
  result: TypeReference,
  dst: Register = context.code.allocate(result),
): Register {
  context.code.emit({
    kind: 'call',
    span: call.span,
    dst,
    callee:
      typeof call.callee === 'number' ? { kind: 'entry', function: call.callee } : call.callee,
    arguments: call.arguments.map((each) =>
      typeof each === 'number' ? { kind: 'value', register: each } : each,
    ),
  });
  return dst;
}

/** Writes the primitive operation `op` over `operands`, inline (primitive-ops.ts); `dst` holds it. */
export function emitPrimitive(
  context: CodeContext,
  { span, op, operands }: PrimitiveToEmit,
  result: TypeReference,
  dst: Register = context.code.allocate(result),
): Register {
  context.code.emit({ kind: 'primitive', span, dst, op, operands: [...operands] });
  return dst;
}
