/**
 * How a flow uses its values, found once per flow, the one record of where each is read and
 * written that lowering (lowering/flow/writer.ts), the held reads (held-reads.ts), liveness
 * (liveness.ts) and the lifetimes analysis read.
 *
 * - A value read once is moved where it is read; one read twice, or a variable, is copied.
 * - Releasing a value ends its lifetime without reading it.
 * - An exit reads what it tests and what it returns.
 * - **A temporary's last use** is the last operation of its block reading, writing or releasing it, for one
 *   used in one block alone and not returned; one used across blocks or returned lives on, past
 *   any operation. A branch reading it as its test reads it after that operation, a test reading
 *   no state an operation changes.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { valuesReadBy } from './flow-graph.ts';
import type { BlockId, Exit, FlowFunction, Operation, ValueId } from './flow-ir.ts';

/** An operation of a flow, or its block's exit (`index` past the last operation). */
export interface FlowPosition {
  readonly block: BlockId;
  readonly index: number;
}

export interface FlowUses {
  /** Where each value is read, an operation or an exit, once per read. */
  readonly reads: ReadonlyMap<ValueId, readonly FlowPosition[]>;
  /** Where each value is written whole, once per write. */
  readonly writes: ReadonlyMap<ValueId, readonly FlowPosition[]>;
  /** Where each value is released. */
  readonly releases: ReadonlyMap<ValueId, readonly FlowPosition[]>;
}

const usesOfFlows = new WeakMap<FlowFunction, FlowUses>();

/** How `flow` uses its values. */
export function usesOf(flow: FlowFunction): FlowUses {
  return memo(usesOfFlows, flow, () => {
    const uses: Counting = { reads: new Map(), writes: new Map(), releases: new Map() };
    for (const [block, { operations, exit }] of flow.blocks.entries()) {
      for (const [index, operation] of operations.entries()) {
        countUses(uses, operation, { block, index });
      }
      for (const value of exitReads(exit)) {
        usedAt(uses.reads, value, { block, index: operations.length });
      }
    }
    return uses;
  });
}

/** One key per position of a flow, equal for equal positions. */
export function positionKey({ block, index }: FlowPosition): string {
  return `${String(block)}:${String(index)}`;
}

/** How often `flow` writes `value` whole. */
export function writeCountOf(flow: FlowFunction, value: ValueId): number {
  return usesOf(flow).writes.get(value)?.length ?? 0;
}

/** The uses being found, which `FlowUses` reads once found. */
interface Counting {
  readonly reads: Map<ValueId, FlowPosition[]>;
  readonly writes: Map<ValueId, FlowPosition[]>;
  readonly releases: Map<ValueId, FlowPosition[]>;
}

/** Notes what `operation`, at `at`, reads, writes and releases. */
function countUses(uses: Counting, operation: Operation, at: FlowPosition): void {
  const { reads, writes, releases } = uses;
  for (const value of valuesReadBy(operation)) {
    usedAt(operation.op === 'release' ? releases : reads, value, at);
  }
  if ('into' in operation) {
    usedAt(writes, operation.into, at);
  }
}

function usedAt(uses: Map<ValueId, FlowPosition[]>, value: ValueId, at: FlowPosition): void {
  memo(uses, value, () => []).push(at);
}

/** What `exit` reads: the value its branch tests, the value it returns. */
function exitReads(exit: Exit): readonly ValueId[] {
  const tested = exit.kind === 'branch' && 'value' in exit.test ? [exit.test.value] : [];
  const returned = exit.kind === 'return' && exit.value !== undefined ? [exit.value] : [];
  return [...tested, ...returned];
}

const lastUsesOfFlows = new WeakMap<FlowFunction, ReadonlyMap<Operation, readonly ValueId[]>>();

/** For each operation, the temporaries whose last use it is (the banner). */
export function lastUsesOf(flow: FlowFunction): ReadonlyMap<Operation, readonly ValueId[]> {
  return memo(lastUsesOfFlows, flow, () => {
    const { reads, writes, releases } = usesOf(flow);
    const ending = new Map<Operation, ValueId[]>();
    flow.values.forEach((value, id) => {
      if (value.kind !== 'temporary') {
        return;
      }
      const positions = [reads, writes, releases].flatMap((uses) => uses.get(id) ?? []);
      const at = lastOperationUsing(flow, positions);
      if (at !== undefined) {
        memo(ending, at, () => []).push(id);
      }
    });
    return ending;
  });
}

/**
 * The last of the operations at `positions`, all in one block and none a return; none where they
 * span blocks or return what they use.
 */
function lastOperationUsing(
  flow: FlowFunction,
  positions: readonly FlowPosition[],
): Operation | undefined {
  const [first] = positions;
  if (first === undefined || positions.some(({ block }) => block !== first.block)) {
    return undefined;
  }
  const { operations, exit } = flow.blocks[first.block] ?? { operations: [], exit: undefined };
  const atExit = positions.some(({ index }) => index === operations.length);
  if (atExit && exit?.kind === 'return') {
    return undefined;
  }
  const last = Math.max(
    -1,
    ...positions.flatMap(({ index }) => (index < operations.length ? [index] : [])),
  );
  return operations[last];
}
