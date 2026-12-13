/**
 * Copy events (proposal 25B, rules 1 and 2): an opening of a node with two holders or more where
 * not all but one came from `clone`. The `nodes` grain records who may hold each node an operation
 * opens (lifetimes/analysis/copy-openings.ts); this decides who still holds there, off the flow
 * (flow-facts.ts).
 *
 * - **Still holding** at an opening: a variable alive after it or held the whole run, a temporary
 *   holding its value (no borrowing read), state the flow doesn't own; the opener itself, which is
 *   written.
 * - **Holding the node itself:** what the analysis finds holding it directly. A handle holds what
 *   is behind it through its state, which is one holder however many hold the handle; state the
 *   flow doesn't own holds what it reaches. What it finds only
 *   reaching it is trusted where that holder holds nothing but what it was made over: a loop's
 *   cursor, what it iterates; a future, what its call was given. Any other holder reaching the
 *   opener's value was handed it, which the flow's keeps say (keeps.ts): a keep of the opener's
 *   variable while the variable lives on, into a holder still holding.
 * - **A variable holding what it made and never handed out** is its value's only holder
 *   (holders/only-holder.ts), whatever the analysis relates to it by types.
 * - **Code run unseen** opens state other code reaches: its opener is that state, one holder, and
 *   its other holders are the values the flow read of state.
 * - **Caused:** an opening every holder of which but one came from `clone` copies with a cause, a
 *   copy the language server marks, at the write and at the `clone`s.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { CopiedBy } from '../../diagnostics/copies.ts';
import type { OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import { isHandleType } from '../../types/properties/handles.ts';
import type { CopyHolder, CopyOpening, FoundHolder } from '../lifetimes/analysis/copy-openings.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';
import { argumentFilling, originOf, ownParameterOf, readOutOf, rootOf } from './flow-values.ts';
import { opensClonedPart } from './holders/cloned-parts.ts';
import { isAsyncCall } from './holders/holder-ends.ts';
import { isOnlyHolder } from './holders/only-holder.ts';
import { isBehind, type KeptIn, type KeptValue, keptValuesOf } from './keeps.ts';

/** An opening and its holders there, as the demands read it. */
export interface CopyEvent {
  readonly opening: CopyOpening;
  readonly at: FlowPosition;
  /** The holder values still holding, the opener's among them where it is a value. */
  readonly values: readonly ValueId[];
  /** The uses the opener's value was kept by in another holder still holding (the banner). */
  readonly keptBy: readonly NodeOf<string>[];
  /** Whether the copy is caused: all its holders but one came from `clone`. */
  readonly caused: boolean;
  readonly by: CopiedBy;
}

/** The copy events among `openings`, of `copy`'s flow: those copying with or without a cause. */
export function copyEventsOf(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  openings: readonly CopyOpening[],
): readonly CopyEvent[] {
  return openings.flatMap((opening) => eventOf(copy, summaryAt, opening));
}

/** The event `opening` makes, none where it copies nothing. */
function eventOf(copy: CopyFlow, summaryAt: SummaryAt, opening: CopyOpening): readonly CopyEvent[] {
  const at = copy.positionOf(opening.operation);
  const { opener } = opening;
  const opened = opener.kind === 'value' ? opener.value : undefined;
  if (
    at === undefined ||
    (opening.own && opened !== undefined && isOnlyHolder(copy, summaryAt, opened, at))
  ) {
    return [];
  }
  const keptBy = opened === undefined ? [] : keptByHolding(copy, summaryAt, opened, at);
  const holders = [opener, ...otherHolders(copy, summaryAt, opening, at)];
  if (holders.length < 2 && keptBy.length === 0) {
    return [];
  }
  const uncloned = holders.filter(
    (holder) => !(holder.kind === 'value' && copy.fromClone(holder.value)),
  );
  const caused =
    uncloned.length + keptBy.length < 2 ||
    (opened !== undefined && opensClonedPart(copy, opening.operation, { variable: opened, at }));
  const values = holders.flatMap((holder) => (holder.kind === 'value' ? [holder.value] : []));
  return [{ opening, at, values, keptBy, caused, by: copiedByOf(opening) }];
}

/**
 * The other holders given a variable's value by keeps before `at` that `holder` was given too, so
 * they hold one node between them, which reach no longer relates once the variable is gone. They
 * still hold at `at`.
 */
function keptAlike(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  holder: ValueId,
  at: FlowPosition,
): readonly ValueId[] {
  const keeps = keepsByPosition(copy, summaryAt).flatMap(({ position, value, into }) => {
    const variable = copy.sourceOf(value);
    return into.kind === 'value' &&
      variable !== undefined &&
      !copy.fromClone(value) &&
      copy.runsBefore(position, at)
      ? [{ variable, into: into.value }]
      : [];
  });
  const given = new Set(keeps.flatMap((keep) => (keep.into === holder ? [keep.variable] : [])));
  const others = keeps.flatMap(({ variable, into }) =>
    into !== holder && given.has(variable) && copy.holdsAt(into, at) ? [into] : [],
  );
  return [...new Set(others)];
}

/**
 * Whether `variable` holds only what the flow made, and the flow put nothing of it in state before
 * `at` but `clone`s: then state holds none of it, whatever reaches the flow's own clones.
 */
function isUnkeptMadeHere(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  variable: ValueId,
  at: FlowPosition,
): boolean {
  const derives = (value: ValueId): boolean => {
    if (copy.fromClone(value)) {
      return false;
    }
    const made = copy.producerOf(value);
    if (made?.op === 'make' && made.made.kind === 'closure') {
      return made.parts.some(derives);
    }
    return value === variable || readOutOf(copy, summaryAt, value).has(variable);
  };
  return (
    copy.flow.values[variable]?.kind === 'variable' &&
    copy.writersOf(variable).every(({ operation }) => copy.givesMade(operation)) &&
    !keepsByPosition(copy, summaryAt).some(
      ({ position, value, into }) =>
        into.kind === 'kept' && copy.runsBefore(position, at) && derives(value),
    )
  );
}

/** The holders of what `opening` opens at `at` beside its opener (the banner). */
function otherHolders(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  opening: CopyOpening,
  at: FlowPosition,
): readonly CopyHolder[] {
  const { opener } = opening;
  const future = opener.kind === 'value' ? awaitedFuture(copy, opener.value) : undefined;
  // What the opened value was read out of holds it as a part, whatever the relations widen.
  const readOut = opener.kind === 'value' ? readOutOf(copy, summaryAt, opener.value) : new Set();
  const holdsWhatWasReadOut = (holder: CopyHolder) =>
    holder.kind === 'value' && readOut.has(holder.value);
  const others = opening.holders
    .map((found) => (future === undefined ? found : asFuture(found, future)))
    .filter(
      (found) =>
        holdsAt(copy, found.holder, at) &&
        (isTrusted(copy, found, opener) || holdsWhatWasReadOut(found.holder)) &&
        (opener.kind === 'value' || readsState(copy, summaryAt, found.holder)) &&
        !(
          found.holder.kind === 'kept' &&
          opener.kind === 'value' &&
          isUnkeptMadeHere(copy, summaryAt, opener.value, at)
        ),
    )
    .map(({ holder }) => holder);
  const partners =
    opener.kind === 'value'
      ? [
          ...(opening.own ? copy.clonePartners(opener.value, at) : []),
          ...keptAlike(copy, summaryAt, opener.value, at),
        ]
      : [];
  return [
    ...others,
    ...partners
      .filter((value) => !others.some((each) => each.kind === 'value' && each.value === value))
      .map((value): CopyHolder => ({ kind: 'value', value })),
  ];
}

/**
 * Whether `holder`, another than the opener, still holds a node at `at` (holders/holder-ends.ts): a
 * value that may hold one, a function value, holding what it captured (a cursor its items), or a
 * future, whose frame holds what its call was given.
 */
function holdsAt(copy: CopyFlow, holder: CopyHolder, at: FlowPosition): boolean {
  if (holder.kind === 'kept') {
    return true;
  }
  const holds =
    copy.mayHoldNodes(holder.value) ||
    copy.flow.values[holder.value]?.type?.kind === 'function' ||
    isAsyncCall(originOf(copy, holder.value));
  return holds && copy.holdsAt(holder.value, at);
}

/** Whether a holder `found` of `opener`'s node holds that node itself (the banner). */
function isTrusted(copy: CopyFlow, found: FoundHolder, opener: CopyHolder): boolean {
  const { holder, directly } = found;
  // State reaching what is opened holds it: state is no cursor or future the relations widen.
  if (holder.kind !== 'value') {
    return true;
  }
  const producer = producingCall(copy, holder.value);
  const future = isAsyncCall(producer);
  // A handle holds what is behind it through its state, one holder however many hold the handle;
  // a future holds what its call was given by value, never state it reaches through a handle.
  const type = copy.flow.values[holder.value]?.type;
  if (type !== undefined && isHandleType(type)) {
    return future && opener.kind === 'value';
  }
  if (directly) {
    return true;
  }
  if (producer === undefined) {
    return false;
  }
  if (producer.role === 'iterate') {
    const [iterated] = producer.arguments;
    return (
      opener.kind === 'kept' ||
      (iterated?.kind === 'value' && rootOf(copy, iterated.value) === opener.value)
    );
  }
  // A future holds what its call was given by value, a value of the flow's; state it reaches through
  // a handle it was given is the handle's.
  return future && opener.kind === 'value';
}

/**
 * The uses keeping `opener`'s value in another holder still holding at `at`: before it, while the
 * variable lived on past the keep (the banner).
 */
function keptByHolding(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  opener: ValueId,
  at: FlowPosition,
): readonly NodeOf<string>[] {
  // A keep of the opener's value or of a part read out of it, as the opener lives on past it.
  return keepsByPosition(copy, summaryAt).flatMap(({ position, value, into }) => {
    const site = copy.siteOf(value);
    return site !== undefined &&
      copy.runsBefore(position, at) &&
      !copy.fromClone(value) &&
      copy.mayHoldNodes(value) &&
      readOutOf(copy, summaryAt, value).has(opener) &&
      copy.liveAfter(opener, position) &&
      stillHolds(copy, into, at, opener)
      ? [site]
      : [];
  });
}

/** Every value the flow's operations keep, with where, once per flow. */
const keptByPosition = new WeakMap<CopyFlow, readonly (KeptValue & { position: FlowPosition })[]>();

function keepsByPosition(copy: CopyFlow, summaryAt: SummaryAt) {
  return memo(keptByPosition, copy, () =>
    copy.flow.blocks.flatMap(({ operations }, block) =>
      operations.flatMap((operation, index) =>
        keptValuesOf(copy, summaryAt, operation).map((kept) => ({
          ...kept,
          position: { block, index },
        })),
      ),
    ),
  );
}

/** Whether what a keep kept in still holds at `at`, being no part of the opener's own value. */
function stillHolds(copy: CopyFlow, into: KeptIn, at: FlowPosition, opener: ValueId): boolean {
  switch (into.kind) {
    case 'kept':
      return true;
    case 'value': {
      // What a handle keeps is in its state, which holds it whatever becomes of the handle.
      const type = copy.flow.values[into.value]?.type;
      const state = type !== undefined && isHandleType(type);
      return (
        into.value !== opener && (state || holdsAt(copy, { kind: 'value', value: into.value }, at))
      );
    }
    case 'made':
      return false;
    default:
      return false;
  }
}

/**
 * The future `value` was read out of with an `await`, through the copies handing it on. State the
 * analysis finds reaching such a value reaches it through that future, which holds what it gave
 * until let go of: the future is the holder the demands judge.
 */
function awaitedFuture(copy: CopyFlow, value: ValueId): ValueId | undefined {
  const origin = originOf(copy, value);
  return origin?.op === 'read' && origin.part.kind === 'given' ? origin.from : undefined;
}

/** `found`, state standing for `future` (`awaitedFuture`). */
function asFuture(found: FoundHolder, future: ValueId): FoundHolder {
  return found.holder.kind === 'kept'
    ? { holder: { kind: 'value', value: future }, directly: true }
    : found;
}

/** The call that made `value`, through the copies handing it on. */
function producingCall(copy: CopyFlow, value: ValueId): OperationOf<'call'> | undefined {
  const origin = originOf(copy, value);
  return origin?.op === 'call' ? origin : undefined;
}

/**
 * Whether `holder`, a value of the flow, holds state it read: through a handle, as a call's result
 * holding what is behind an input's handle, or as a cursor over such a value. Only those share a
 * node with the state code run unseen opens; the relations by types find anything else alike.
 */
function readsState(copy: CopyFlow, summaryAt: SummaryAt, holder: CopyHolder): boolean {
  const seen = new Set<ValueId>();
  const reads = (value: ValueId): boolean => {
    // A value from `clone` is a holder of its own, made to be held across what may change state.
    if (seen.has(value) || copy.fromClone(value)) {
      return false;
    }
    seen.add(value);
    if (copy.flow.values[value]?.kind === 'variable') {
      return copy
        .writersOf(value)
        .some(({ operation }) => operation.op === 'copy' && reads(operation.from));
    }
    const producer = copy.producerOf(value);
    switch (producer?.op) {
      case 'copy':
        return reads(producer.from);
      case 'read':
        // What a future gave is the future's, which holds state only as its call's result does.
        return producer.part.kind === 'behind' || reads(producer.from);
      case 'call':
        return callReadsState(copy, producer, summaryAt, reads);
      default:
        return false;
    }
  };
  if (holder.kind !== 'value') {
    return false;
  }
  // A function value read of state is state's own, which no write opens; one a call made over
  // state, a cursor, holds what it captured of it.
  if (copy.flow.values[holder.value]?.type?.kind === 'function') {
    const made = producingCall(copy, holder.value);
    return made !== undefined && callReadsState(copy, made, summaryAt, reads);
  }
  return reads(holder.value);
}

/** Whether a call's result holds state: behind an input's handle, or an argument's that does. */
function callReadsState(
  { flow }: CopyFlow,
  call: OperationOf<'call'>,
  summaryAt: SummaryAt,
  reads: (value: ValueId) => boolean,
): boolean {
  const summary = call.call.kind === 'function' ? summaryAt(call.call) : undefined;
  if (summary === undefined) {
    return false;
  }
  return summary.result.relations.some(({ input, relation }) => {
    if (relation === 'movedFrom') {
      return false;
    }
    if (isBehind(input)) {
      return true;
    }
    const index = ownParameterOf(input);
    const argument = index === undefined ? undefined : argumentFilling(call, index);
    if (argument === undefined) {
      return false;
    }
    // A handle reaching the result holds it in its state; a result holding the handle holds no
    // state by that, a handle being no node a write opens. A value holds it as a part.
    const type = flow.values[argument]?.type;
    return type !== undefined && isHandleType(type) ? relation === 'reachedBy' : reads(argument);
  });
}

/** What copies in an opening. */
function copiedByOf({ unseen, operation }: CopyOpening): CopiedBy {
  if (unseen) {
    return 'unseen';
  }
  return operation.op === 'write' ? 'write' : 'call';
}
