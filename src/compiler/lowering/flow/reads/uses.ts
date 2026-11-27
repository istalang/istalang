/**
 * How a flow uses its values, found once per flow (../writer.ts, held-reads.ts): where each is
 * read, and how often each is written.
 *
 * - A value read once is moved where it is read; one read twice, or a variable, is copied.
 * - Releasing a register ends its lifetime without reading it.
 * - An exit reads what it tests and what it returns.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { valuesReadBy } from '../../../checker/surface/flow/flow-graph.ts';
import type {
  BlockId,
  Exit,
  FlowFunction,
  Operation,
  ValueId,
} from '../../../checker/surface/flow/flow-ir.ts';

/** An operation of a flow, or its block's exit (`index` past the last operation). */
export interface FlowPosition {
  readonly block: BlockId;
  readonly index: number;
}

export interface FlowUses {
  /** Where each value is read, an operation or an exit, once per read. */
  readonly reads: ReadonlyMap<ValueId, readonly FlowPosition[]>;
  readonly writes: ReadonlyMap<ValueId, number>;
}

const usesOfFlows = new WeakMap<FlowFunction, FlowUses>();

/** How `flow` uses its values. */
export function usesOf(flow: FlowFunction): FlowUses {
  return memo(usesOfFlows, flow, () => {
    const uses: Counting = { reads: new Map(), writes: new Map() };
    for (const [block, { operations, exit }] of flow.blocks.entries()) {
      for (const [index, operation] of operations.entries()) {
        countUses(uses, operation, { block, index });
      }
      for (const value of exitReads(exit)) {
        readAt(uses.reads, value, { block, index: operations.length });
      }
    }
    return uses;
  });
}

/** The uses being found, which `FlowUses` reads once found. */
interface Counting {
  readonly reads: Map<ValueId, FlowPosition[]>;
  readonly writes: Map<ValueId, number>;
}

/** Counts what `operation`, at `at`, reads, writes and keeps. */
function countUses({ reads, writes }: Counting, operation: Operation, at: FlowPosition): void {
  if (operation.op !== 'release') {
    for (const value of valuesReadBy(operation)) {
      readAt(reads, value, at);
    }
  }
  if ('into' in operation) {
    writes.set(operation.into, (writes.get(operation.into) ?? 0) + 1);
  }
}

function readAt(reads: Map<ValueId, FlowPosition[]>, value: ValueId, at: FlowPosition): void {
  memo(reads, value, () => []).push(at);
}

/** What `exit` reads: the value its branch tests, the value it returns. */
function exitReads(exit: Exit): readonly ValueId[] {
  const tested = exit.kind === 'branch' && 'value' in exit.test ? [exit.test.value] : [];
  const returned = exit.kind === 'return' && exit.value !== undefined ? [exit.value] : [];
  return [...tested, ...returned];
}
