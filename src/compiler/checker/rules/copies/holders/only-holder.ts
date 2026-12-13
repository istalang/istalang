/**
 * A variable holding a value no other holder can hold: one it made itself and never handed out (a
 * local accumulator, `let items = []; … items.push(item)`). Whatever the `nodes` grain relates to
 * it by types, a value put into it is a part of it, never it, so nothing else holds its node.
 *
 * - **Made itself:** every write reaching the opening gives it a value made there (a literal) or a
 *   call's result holding no input's node itself (fresh at the top); never a `clone`'s, which shares.
 *   A transient made its value in whichever execution ran first, its cell the one holder of it.
 * - **Never handed out:** each read of it before the opening is a place it is written through, or a
 *   borrowing read only a call reads, which neither keeps it nor gives a result holding its node (an
 *   item of it is a node of its own).
 */

import { transientsOf } from '../../../surface/flow/flow-graph.ts';
import type { Operation, ValueId } from '../../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../../surface/flow/uses.ts';
import { parameterFilledBy } from '../../flow/passed-places.ts';
import { partReadKindOf } from '../../lifetimes/analysis/state/paths.ts';
import type { Input } from '../../lifetimes/input.ts';
import { keepsParameter } from '../../words/kept.ts';
import type { SummaryAt } from '../blame.ts';
import type { CopyFlow } from '../flow-facts.ts';
import { isAsyncCall } from './holder-ends.ts';

/** Whether `variable` alone holds its value at `at` (the banner). */
export function isOnlyHolder(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  variable: ValueId,
  at: FlowPosition,
): boolean {
  const { flow } = copy;
  // A transient's cell is one holder, however many executions share it (§7.1).
  const shared = copy.heldThroughout(variable) && !transientsOf(flow).includes(variable);
  if (flow.values[variable]?.kind !== 'variable' || shared) {
    return false;
  }
  const writes = copy.writersOf(variable).filter((each) => copy.runsBefore(each.at, at));
  if (writes.length === 0 || !writes.every(({ operation }) => copy.givesMade(operation))) {
    return false;
  }
  return flow.blocks.every(({ operations }, block) =>
    operations.every((operation, index) => {
      const position = { block, index };
      if (!copy.runsBefore(position, at)) {
        return true;
      }
      return (
        operation.op !== 'copy' ||
        operation.from !== variable ||
        readOnly(copy, summaryAt, operation.into)
      );
    }),
  );
}

/** Whether temporary `value`, a read of a variable at its name, is only read by calls (the banner). */
function readOnly(copy: CopyFlow, summaryAt: SummaryAt, value: ValueId): boolean {
  if (!copy.borrows(value)) {
    return false;
  }
  return copy.flow.blocks.every(
    ({ operations, exit }) =>
      operations.every((operation) => readsOnly(summaryAt, operation, value)) &&
      !(exit.kind === 'return' && exit.value === value),
  );
}

/** Whether `operation`, if it uses `value`, only reads it. */
function readsOnly(summaryAt: SummaryAt, operation: Operation, value: ValueId): boolean {
  switch (operation.op) {
    case 'compute':
    case 'release':
    case 'suspend':
      return true;
    case 'call': {
      const position = operation.arguments.findIndex(
        (argument) => argument.kind === 'value' && argument.value === value,
      );
      if (position < 0) {
        return true;
      }
      const parameter = parameterFilledBy(operation, position);
      const summary = operation.call.kind === 'function' ? summaryAt(operation.call) : undefined;
      // An async call's frame holds what it is given until it ends (proposal 25B, rule 3).
      return (
        !isAsyncCall(operation) &&
        parameter !== undefined &&
        summary !== undefined &&
        !keepsParameter(summary, parameter, true) &&
        summary.result.relations.every(
          ({ input, relation }) =>
            relation === 'reachedBy' ||
            relation === 'movedFrom' ||
            ownNodeParameterOf(input) !== parameter,
        )
      );
    }
    case 'copy':
    case 'read':
      return operation.from !== value;
    case 'make':
      return !operation.parts.includes(value);
    case 'write':
      return operation.value !== value;
    case 'callValue':
      return (
        operation.callee !== value &&
        !operation.arguments.some(
          (argument) => argument.kind === 'value' && argument.value === value,
        )
      );
    case 'unknown':
      return !operation.operands.includes(value);
    default:
      return true;
  }
}

/**
 * The parameter whose own node `input` stands for: the parameter, or a part read inside its value
 * at the `nodes` grain, never an item of an unbounded node, a node of its own.
 */
function ownNodeParameterOf(input: Input): number | undefined {
  if (input.kind === 'parameter') {
    return input.index;
  }
  return input.kind === 'path' && partReadKindOf(input.part, 'nodes') === 'part'
    ? ownNodeParameterOf(input.of)
    : undefined;
}
