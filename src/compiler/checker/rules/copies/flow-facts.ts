/**
 * What the copy demands read off one flow (proposal 25B, rules 2 and 3): where each operation stands
 * and what gave each value, which holders are alive where, which reads hold their value, and which
 * values came from `clone`. The runtime's holders are lowering's (lowering/flow/), so this reads
 * the flow as lowering does, trusting no fact (surface/flow/held-reads.ts `readFactsOf`).
 *
 * - **A holder alive at an operation** is one used after it, or by it as a value: a variable past
 *   its last use has let go (rule 3); what the flow doesn't own is held the whole time it runs, and
 *   a temporary holds unless it borrows, each as surface/flow/holder-kinds.ts says, as lowering
 *   lets go.
 * - **From `clone`:** what a `clone` call gives, and a variable only such values are written into.
 *   A `clone` of a variable at its last use holding only what the flow made shares nothing another
 *   holder keeps, so it counts as no `clone` (rule 2): the value is the source's, handed on.
 */

import { operatorFunctions } from '../../../../foundation/language/well-known/implicit-calls.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { nodesReachedFrom } from '../../../../foundation/structures/graphs/reachable.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { NestedParameter } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { isCloneFunction, isLanguageFunction } from '../../surface/declared/language-functions.ts';
import { ownsParameter } from '../../surface/declared/parameters.ts';
import { referenceParameters, successorsOf } from '../../surface/flow/flow-graph.ts';
import type {
  BlockId,
  FlowFunction,
  Operation,
  OperationOf,
  ValueId,
} from '../../surface/flow/flow-ir.ts';
import { heldReads, readFactsOf } from '../../surface/flow/held-reads.ts';
import { type FlowOwnership, holderKindOf } from '../../surface/flow/holder-kinds.ts';
import { lifeEndsOf, liveAfterOf } from '../../surface/flow/liveness.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import type { Type } from '../../types/type/index.ts';
import { elementSlotOf, wellKnownArguments } from '../../types/type/well-known.ts';
import { clonesOf, type GivingCall } from '../flow/given-values.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import type { TypeRelations } from '../lifetimes/type-facts/relations.ts';
import type { SummaryAt } from './blame.ts';
import { handsItsSourceOn } from './clone-uses.ts';
import { originOf } from './flow-values.ts';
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
  /**
   * Whether an item `value`, a collection, holds may hold such a node: an `Array`'s item, a `Map`'s
   * key or value; any other type's, unknown, may.
   */
  readonly itemsMayHoldNodes: (value: ValueId) => boolean;
  /** Whether values of the two types may share a node (`TypeRelations.mayShare`). */
  readonly mayShare: (first: Type, second: Type) => boolean;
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
   * The `clone` calls `value` came from (the banner), none where one of them hands its source on:
   * values from one share a node with no `clone` between them.
   */
  readonly clonedBy: (value: ValueId) => readonly GivingCall[];
  /**
   * Whether `operation` writes a variable a value made there: a literal, or a call's result holding
   * no input's node itself, at the top or as its items; never a `clone`'s, which shares.
   */
  readonly givesMade: (operation: Operation) => boolean;
  /**
   * The expression temporary `value` is the value of: for one converted to fit its place, the
   * converted expression's, never the place it is written to.
   */
  readonly siteOf: (value: ValueId) => NodeOf<string> | undefined;
  /** The variable temporary `value` copies at a name, if it does. */
  readonly sourceOf: (value: ValueId) => ValueId | undefined;
  /** Whether `from` may run before `to`, on some path from one to the other. */
  readonly runsBefore: (from: FlowPosition, to: FlowPosition) => boolean;
  /**
   * The container and key `call` reads an element of, where it gives one of the values an `Array`
   * or a `Map` holds, a slot of its own (`elementSlotOf`); none for a slice or a type's own
   * `op_index`, which compute what they give.
   */
  /**
   * The closure `call` calls, where the flow made it and names it once, as a variable written once
   * or a part of a struct or tuple it made: what calling it does, and the values it captured, in
   * its captures' order.
   */
  readonly closureCalledBy: (
    call: OperationOf<'callValue'>,
  ) => { readonly summary: Summary; readonly captured: readonly ValueId[] } | undefined;
  readonly elementReadBy: (
    call: OperationOf<'call'>,
  ) => { readonly of: ValueId; readonly key: ValueId } | undefined;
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
    closureSummary,
    relations,
  }: {
    readonly parameters: FlowParameters;
    readonly summaryAt: SummaryAt;
    /** What calling the closure of a nested flow does, where known. */
    readonly closureSummary: (closure: FlowFunction) => Summary | undefined;
    readonly relations: Pick<TypeRelations, 'holdsUnbounded' | 'mayShare'>;
  },
): CopyFlow {
  const { positions, producers, writers } = operationsOf(flow);
  const runsBefore = runsBeforeIn(flow);
  const references = referenceParameters(flow, parameters ?? []);
  const facts = readFactsOf(flow, checker, references);
  const held = heldReads(flow, facts);
  const liveAfter = liveAfterOf(flow, facts);
  const ownership = ownershipOf(parameters, held);
  const kindOf = (value: ValueId) => holderKindOf(flow, value, ownership);
  const heldThroughout = (value: ValueId) => kindOf(value) === 'outside';
  const givesMade = (operation: Operation) =>
    operation.op === 'copy' && isMade(producers.get(operation.from), summaryAt);
  // Read once the flow is built: whether a clone hands on reads the keeps, which read the flow.
  let ends: HolderEnds | undefined;
  const holderEnds = () => {
    ends ??= holderEndsOf(copy, {
      reachesDisposable: (type) => checker.reachesDisposable(type),
      lifeEnds: lifeEndsOf(flow, facts),
      parametersOf: (declaration) => checker.parametersOf(declaration),
    });
    return ends;
  };
  const copy: CopyFlow = {
    flow,
    positionOf: (operation) => positions.get(operation),
    producerOf: (value) => producers.get(value),
    writersOf: (value) => writers.get(value) ?? [],
    liveAfter,
    ...typeFactsOf(checker, flow, relations),
    holdsAt: (value, at) => holderEnds().holdsAt(value, at),
    lingersBefore: (holder, at) => holderEnds().lingersBefore(holder, at),
    heldThroughout,
    heldRead: (value) => held.has(value),
    borrows: (value) => kindOf(value) === 'borrowing',
    fromClone: (value) => copy.clonedBy(value).length > 0,
    clonedBy: (value) => {
      const calls = clonesOf(flow, (callee) => isCloneFunction(checker, callee)).get(value) ?? [];
      // A `clone` lowering hands its source on through counts as none (`handsItsSourceOn`).
      // Lowering hands a source on only through a `clone` called by name.
      return calls.every((call) => call.op !== 'call' || !copy.cloneHandsOn(call)) ? calls : [];
    },
    cloneHandsOn: (call) => handsItsSourceOn(copy, summaryAt, call),
    givesMade,
    runsBefore,
    sourceOf: (value) => sourceVariable(flow, writers, value),
    elementReadBy: (call) => elementRead(checker, flow, call),
    closureCalledBy: (call) => closureMadeFor(closureSummary, functionOrigin(copy, call.callee)),
    siteOf: (value) => siteIn(flow, convertedFrom(producers.get(value)) ?? value),
  };
  return copy;
}

/** What the demands read of a flow's values by their types alone. */
function typeFactsOf(
  checker: CheckerContext,
  flow: FlowFunction,
  relations: Pick<TypeRelations, 'holdsUnbounded' | 'mayShare'>,
): Pick<CopyFlow, 'mayHoldNodes' | 'itemsMayHoldNodes' | 'mayShare' | 'mayReachDisposable'> {
  const typeOf = (value: ValueId) => flow.values[value]?.type;
  const unknownOr = (type: Type | undefined, holds: (known: Type) => boolean) =>
    type === undefined || holds(type);
  return {
    mayHoldNodes: (value) => unknownOr(typeOf(value), relations.holdsUnbounded),
    itemsMayHoldNodes: (value) => itemsMayHold(checker, relations, typeOf(value)),
    mayShare: (first, second) => relations.mayShare(first, second),
    mayReachDisposable: (value) =>
      unknownOr(typeOf(value), (type) => checker.reachesDisposable(type)),
  };
}

/** Whether an item of a collection of `type` may hold an unbounded node (`itemsMayHoldNodes`). */
function itemsMayHold(
  checker: CheckerContext,
  relations: Pick<TypeRelations, 'holdsUnbounded'>,
  type: Type | undefined,
): boolean {
  const items =
    type === undefined
      ? undefined
      : (wellKnownArguments(checker, wellKnown.array, type) ??
        wellKnownArguments(checker, wellKnown.map, type));
  return items === undefined || items.some((each) => relations.holdsUnbounded(each));
}

/**
 * The operation that made the function value `value` (`originOf`), followed through a part read
 * out of a struct or a tuple the flow made to the part put there.
 */
function functionOrigin(copy: CopyFlow, value: ValueId): Operation | undefined {
  const origin = originOf(copy, value);
  if (origin?.op !== 'read' || origin.part.kind !== 'step') {
    return origin;
  }
  const whole = originOf(copy, origin.from);
  const { step } = origin.part;
  if (whole?.op !== 'make') {
    return origin;
  }
  const named = step !== undefined && typeof step !== 'number' && step.kind === 'field';
  const fields = whole.made.kind === 'struct' ? whole.made.fields : [];
  const index = named ? fields.indexOf(step.name) : step;
  const part = typeof index === 'number' ? whole.parts[index] : undefined;
  return part === undefined ? origin : functionOrigin(copy, part);
}

/** The closure `made` makes, where it makes one whose summary is known (`closureCalledBy`). */
function closureMadeFor(
  closureSummary: (closure: FlowFunction) => Summary | undefined,
  made: Operation | undefined,
): { readonly summary: Summary; readonly captured: readonly ValueId[] } | undefined {
  if (made?.op !== 'make' || made.made.kind !== 'closure') {
    return undefined;
  }
  const summary = closureSummary(made.made.function);
  return summary === undefined ? undefined : { summary, captured: made.parts };
}

/**
 * Whether `declaration` is one of the prelude's extern `op_index`, an `Array`'s or a `Map`'s, which
 * give a value the container holds, where a type's own `op_index` computes what it gives.
 */
function isPreludeIndex(checker: CheckerContext, declaration: FunctionDeclaration): boolean {
  return (
    declaration.isExtern &&
    isLanguageFunction(checker, { role: 'prelude', name: operatorFunctions.index }, declaration)
  );
}

/** The element `call` reads (`CopyFlow.elementReadBy`). */
function elementRead(
  checker: CheckerContext,
  flow: FlowFunction,
  call: OperationOf<'call'>,
): { readonly of: ValueId; readonly key: ValueId } | undefined {
  const [container, key] = call.arguments;
  if (
    call.call.kind !== 'function' ||
    !isPreludeIndex(checker, call.call.function) ||
    container?.kind !== 'value' ||
    key?.kind !== 'value'
  ) {
    return undefined;
  }
  const [containerType, keyType] = [
    flow.values[container.value]?.type,
    flow.values[key.value]?.type,
  ];
  return containerType !== undefined &&
    keyType !== undefined &&
    elementSlotOf(checker, containerType, keyType) !== undefined
    ? { of: container.value, key: key.value }
    : undefined;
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

/** What `producer` converts to fit a place, where it is such a conversion. */
function convertedFrom(producer: Operation | undefined): ValueId | undefined {
  return producer?.op === 'copy' && producer.fit !== undefined ? producer.from : undefined;
}

/** The values `operation` writes whole. */
function valuesWritten(operation: Operation): readonly ValueId[] {
  return 'into' in operation ? [operation.into] : [];
}

/** What the demands know of a flow's holders: the parameters it owns, as their words say. */
function ownershipOf(parameters: FlowParameters, held: ReadonlySet<ValueId>): FlowOwnership {
  return {
    ownsParameter: (index) => {
      const parameter = parameters?.[index];
      return parameter !== undefined && ownsParameter(parameter);
    },
    holds: (read) => held.has(read),
  };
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

/**
 * Whether `producer` made its value: a literal, or a call whose result is fresh at the top and in
 * its items, none of them a part of what it was given (a rest pattern's, a slice's).
 */
function isMade(producer: Operation | undefined, summaryAt: SummaryAt): boolean {
  if (producer?.op === 'make') {
    return producer.made.kind !== 'closure' && producer.made.kind !== 'function';
  }
  if (producer?.op !== 'call' || producer.call.kind !== 'function') {
    return false;
  }
  const result = summaryAt(producer.call)?.result;
  return (
    result !== undefined &&
    [...result.relations, ...(result.items?.relations ?? [])].every(
      ({ relation }) => relation === 'reaches',
    )
  );
}
