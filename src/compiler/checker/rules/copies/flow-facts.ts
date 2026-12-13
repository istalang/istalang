/**
 * What the copy demands read off one flow (proposal 25B, rules 2 and 3): where each operation stands
 * and what gave each value, which holders are alive where, which reads hold their value, and which
 * values came from `clone`. The runtime's holders are lowering's (lowering/flow/), so this reads
 * the flow as lowering does, trusting no fact (surface/flow/held-reads.ts `readFactsOf`).
 *
 * - **A holder alive at an operation** is one used after it, or by it as a value: a variable past
 *   its last use has let go (rule 3); a parameter taken plain or by `&`, a capture, a global and a
 *   transient (§7.1, its cell shared by every execution) are held by what the flow doesn't own the
 *   whole time it runs.
 * - **A temporary holds** unless it is a read that borrows (held-reads.ts): a copy out of a value or
 *   a part read, used while nothing changes it.
 * - **From `clone`:** what a `clone` call gives, and a variable only such values are written into.
 *   A `clone` of a variable at its last use holding only what the flow made shares nothing another
 *   holder keeps, so it counts as no `clone` (rule 2): the value is the source's, handed on.
 */

import { nodesReachedFrom } from '../../../../foundation/structures/graphs/reachable.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { NestedParameter } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { isCloneCall } from '../../surface/declared/clone-function.ts';
import { ownsParameter } from '../../surface/declared/owned-parameters.ts';
import { referenceParameters, successorsOf, transientsOf } from '../../surface/flow/flow-graph.ts';
import type {
  BlockId,
  FlowFunction,
  Operation,
  OperationOf,
  ValueId,
} from '../../surface/flow/flow-ir.ts';
import { heldReads, readFactsOf } from '../../surface/flow/held-reads.ts';
import { lifeEndsOf, liveAfterOf } from '../../surface/flow/liveness.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import type { TypeRelations } from '../lifetimes/type-facts/relations.ts';
import type { SummaryAt } from './blame.ts';
import { handsItsSourceOn } from './clone-uses.ts';
import { hasEntryValue } from './flow-values.ts';
import { type HolderEnds, holderEndsOf } from './holders/holder-ends.ts';

/** What the demands read of one flow (the banner). */
export interface CopyFlow {
  readonly flow: FlowFunction;
  readonly positionOf: (operation: Operation) => FlowPosition | undefined;
  /** The operation writing temporary `value`, written once. */
  readonly producerOf: (value: ValueId) => Operation | undefined;
  /** The operations writing variable `value`, at their positions. */
  readonly writersOf: (value: ValueId) => readonly Positioned[];
  /** Whether `value`, a variable, is alive right after `at`. */
  readonly liveAfter: (value: ValueId, at: FlowPosition) => boolean;
  /**
   * Whether `value` may hold a node a write opens: its type may hold an unbounded node by value; a
   * handle holds none, its state being the holder.
   */
  readonly mayHoldNodes: (value: ValueId) => boolean;
  /** Whether `value` may reach a disposable, so letting go of it may run `dispose`. */
  readonly mayReachDisposable: (value: ValueId) => boolean;
  /** Whether `value` still holds at `at`, by rule 3's table (holders/holder-ends.ts). */
  readonly holdsAt: (value: ValueId, at: FlowPosition) => boolean;
  /** Whether `holder`, a variable or a held read, lingers right before `at` (holders/holder-ends.ts). */
  readonly lingersBefore: (holder: ValueId, at: FlowPosition) => boolean;
  /** Whether `value` is held for the whole run by what the flow doesn't own (the banner). */
  readonly heldThroughout: (value: ValueId) => boolean;
  /** Whether `value`, a temporary, is a read borrowing what it reads (the banner). */
  readonly borrows: (value: ValueId) => boolean;
  /** Whether `value`, a temporary, is a read holding its value (held-reads.ts). */
  readonly heldRead: (value: ValueId) => boolean;
  /**
   * Whether a `clone` call hands its source on: a variable at its last use holding only what the
   * flow made, which no other holder shares (the banner).
   */
  readonly cloneHandsOn: (call: OperationOf<'call'>) => boolean;
  /** Whether `value` came from `clone` (the banner). */
  readonly fromClone: (value: ValueId) => boolean;
  /**
   * Whether `operation` writes a variable a value made there: a literal, or a call's result holding
   * no input's node itself (fresh at the top); never a `clone`'s, which shares.
   */
  readonly givesMade: (operation: Operation) => boolean;
  /** The expression temporary `value` is the value of. */
  readonly siteOf: (value: ValueId) => NodeOf<string> | undefined;
  /** The variable temporary `value` copies at a name, if it does. */
  readonly sourceOf: (value: ValueId) => ValueId | undefined;
  /** Whether `from` may run before `to`, on some path from one to the other. */
  readonly runsBefore: (from: FlowPosition, to: FlowPosition) => boolean;
}

/** An operation and where it stands. */
interface Positioned {
  readonly operation: Operation;
  readonly at: FlowPosition;
}

/** How a flow's parameters take their arguments, by position; undefined where unknown. */
export type FlowParameters = readonly NestedParameter[] | undefined;

/** What the demands read of `flow`, whose parameters take their arguments as `parameters` say. */
export function copyFlowOf(
  checker: CheckerContext,
  flow: FlowFunction,
  {
    parameters,
    summaryAt,
    relations,
  }: {
    readonly parameters: FlowParameters;
    readonly summaryAt: SummaryAt;
    readonly relations: Pick<TypeRelations, 'holdsUnbounded'>;
  },
): CopyFlow {
  const { positions, producers, writers } = operationsOf(flow);
  const runsBefore = runsBeforeIn(flow);
  const references = referenceParameters(flow, parameters ?? []);
  const facts = readFactsOf(flow, checker, references);
  const held = heldReads(flow, facts);
  const liveAfter = liveAfterOf(flow, facts);
  const heldThroughout = (value: ValueId) => isHeldThroughout(flow, value, parameters);
  const givesMade = (operation: Operation) =>
    operation.op === 'copy' && isMade(producers.get(operation.from), summaryAt);
  // Read once the flow is built: whether a clone hands on reads the keeps, which read the flow.
  let cloned: ReadonlySet<ValueId> | undefined;
  let ends: HolderEnds | undefined;
  const holderEnds = () => {
    ends ??= holderEndsOf(copy, {
      reachesDisposable: (type) => checker.reachesDisposable(type),
      lifeEnds: lifeEndsOf(flow, facts),
    });
    return ends;
  };
  const copy: CopyFlow = {
    flow,
    positionOf: (operation) => positions.get(operation),
    producerOf: (value) => producers.get(value),
    writersOf: (value) => writers.get(value) ?? [],
    liveAfter,
    mayHoldNodes: (value) => {
      const type = flow.values[value]?.type;
      return type === undefined || relations.holdsUnbounded(type);
    },
    mayReachDisposable: (value) => {
      const type = flow.values[value]?.type;
      return type === undefined || checker.reachesDisposable(type);
    },
    holdsAt: (value, at) => holderEnds().holdsAt(value, at),
    lingersBefore: (holder, at) => holderEnds().lingersBefore(holder, at),
    heldThroughout,
    heldRead: (value) => held.has(value),
    borrows: (value) => {
      const producer = producers.get(value);
      return (producer?.op === 'copy' || producer?.op === 'read') && !held.has(value);
    },
    fromClone: (value) => {
      cloned ??= clonedValues(checker, { flow, writers }, (call) => copy.cloneHandsOn(call));
      return cloned.has(value);
    },
    cloneHandsOn: (call) => handsItsSourceOn(copy, summaryAt, call),
    givesMade,
    runsBefore,
    sourceOf: (value) => sourceVariable(flow, writers, value),
    siteOf: (value) => siteIn(flow, value),
  };
  return copy;
}

/** `flow`'s operations by position, and each value's producer and writes. */
function operationsOf(flow: FlowFunction) {
  const positioned = flow.blocks.flatMap(({ operations }, block) =>
    operations.map((operation, index) => ({ operation, at: { block, index } })),
  );
  const positions = new Map(positioned.map(({ operation, at }) => [operation, at] as const));
  const producers = new Map<ValueId, Operation>();
  const writers = new Map<ValueId, Positioned[]>();
  for (const each of positioned) {
    for (const value of valuesWritten(each.operation)) {
      producers.set(value, each.operation);
      memo(writers, value, () => []).push(each);
    }
  }
  return { positions, producers, writers };
}

/** Whether `from` may run before `to` in `flow`, on some path from one to the other. */
function runsBeforeIn(flow: FlowFunction): (from: FlowPosition, to: FlowPosition) => boolean {
  const reached = new Map<BlockId, ReadonlySet<BlockId>>();
  const exitOf = (block: BlockId) => flow.blocks[block]?.exit ?? { kind: 'stop' as const };
  const reachedFrom = (block: BlockId) =>
    memo(reached, block, () =>
      nodesReachedFrom(successorsOf(exitOf(block)), (each) => successorsOf(exitOf(each))),
    );
  return (from, to) =>
    (from.block === to.block && from.index < to.index) || reachedFrom(from.block).has(to.block);
}

/** The expression computing temporary `value`; none where a pattern binds it at its name. */
function siteIn(flow: FlowFunction, value: ValueId): NodeOf<string> | undefined {
  const found = flow.values[value];
  if (found?.kind !== 'temporary') {
    return undefined;
  }
  const binds = flow.values.some(
    (each) => each.kind === 'variable' && each.entity.name === found.site,
  );
  return binds ? undefined : found.site;
}

/** The values `operation` writes whole. */
function valuesWritten(operation: Operation): readonly ValueId[] {
  return 'into' in operation ? [operation.into] : [];
}

/**
 * Whether what the flow doesn't own holds `value` the whole run: a parameter taken plain or by `&`
 * (its caller's), a capture, a global; every parameter where its words are unknown.
 */
function isHeldThroughout(flow: FlowFunction, value: ValueId, parameters: FlowParameters): boolean {
  const found = flow.values[value];
  if (
    found?.kind === 'global' ||
    flow.captures.includes(value) ||
    transientsOf(flow).includes(value)
  ) {
    return true;
  }
  const index = flow.parameters.indexOf(value);
  if (index < 0) {
    return false;
  }
  const parameter = parameters?.[index];
  return parameter === undefined || !ownsParameter(parameter);
}

/**
 * The values from `clone` (the banner): what a `clone` call not handing its argument on gives, and
 * the variables only such values are written into, to a fixed point.
 */
function clonedValues(
  checker: CheckerContext,
  {
    flow,
    writers,
  }: {
    readonly flow: FlowFunction;
    readonly writers: ReadonlyMap<ValueId, readonly Positioned[]>;
  },
  cloneHandsOn: (call: OperationOf<'call'>) => boolean,
): ReadonlySet<ValueId> {
  const cloned = new Set<ValueId>();
  const gives = (operation: Operation): boolean => {
    if (operation.op === 'copy') {
      return cloned.has(operation.from);
    }
    return operation.op === 'call' && isCloneCall(checker, operation) && !cloneHandsOn(operation);
  };
  for (let grew = true; grew; ) {
    grew = false;
    for (const [value, written] of writers) {
      // A variable holding a value at the entry holds it before any write: no `clone`'s alone.
      if (
        !(cloned.has(value) || hasEntryValue(flow, value)) &&
        written.every(({ operation }) => gives(operation))
      ) {
        cloned.add(value);
        grew = true;
      }
    }
  }
  return cloned;
}

/** The variable a temporary `value` copies at a name, if it does. */
function sourceVariable(
  flow: FlowFunction,
  writers: ReadonlyMap<ValueId, readonly Positioned[]>,
  value: ValueId,
): ValueId | undefined {
  const [written] = writers.get(value) ?? [];
  const operation = written?.operation;
  return operation?.op === 'copy' && flow.values[operation.from]?.kind === 'variable'
    ? operation.from
    : undefined;
}

/** Whether `producer` made its value: a literal, or a call whose result is fresh at the top. */
function isMade(producer: Operation | undefined, summaryAt: SummaryAt): boolean {
  if (producer?.op === 'make') {
    return producer.made.kind !== 'closure' && producer.made.kind !== 'function';
  }
  if (producer?.op !== 'call' || producer.call.kind !== 'function') {
    return false;
  }
  const summary = summaryAt(producer.call);
  return summary?.result.relations.every(({ relation }) => relation === 'reaches') === true;
}
