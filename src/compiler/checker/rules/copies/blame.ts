/**
 * Where a copy's extra holder appears (proposal 25B, rule 2: "the demand is made on the line where
 * the extra holder appears"): the expression handing a value to a second holder while the first
 * keeps it, which a `clone` there marks as the cause. Read off the flow, back from each holder of
 * the opened node to the operations that gave it its value, or kept a value in it, each step back
 * as `sourcesOf` gives it (../lifetimes/summaries/value-sources.ts), the grain's own.
 *
 * - **A second holder appears** where a value is read out of a holder that holds on after: a copy
 *   out of a variable alive past it, or of one held for the whole run (a plain parameter, a
 *   capture, a global); a part read out of such a holder, or one a read holds (held-reads.ts), or
 *   read through a handle, whose state holds on; a call whose result holds what one of its inputs holds, where the input
 *   is no argument's own value handing a second holder on itself.
 * - **Handed on** is no second holder: a copy out of a variable at its last use moves it, so the
 *   holder it came from is followed instead. Nor is a `clone`'s value, a holder apart.
 * - **Kept in a holder:** a holder reaching the opened node through what it keeps was given it by a
 *   call keeping an argument in it (its summary) or a write into it.
 * - **Kept from the opener:** a keep of the opener's value, or a part read out of it, into a holder
 *   of the opened node while the opener lives on, is where that holder appeared (`keptInHolders`): a
 *   handle keeps into its state.
 */

import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import type { Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { type FlowPosition, positionKey } from '../../surface/flow/uses.ts';
import { isHandleType } from '../../types/properties/handles.ts';
import { isBehindPart } from '../flow/behind-parts.ts';
import { isAsyncCall } from '../flow/given-values.ts';
import type { CopyHolder } from '../lifetimes/analysis/copy-openings/holders.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import { isOwnInput, sourcesOf, type ValueSource } from '../lifetimes/summaries/value-sources.ts';
import { holderValues } from './events.ts';
import type { CopyFlow } from './flow-facts.ts';
import { readOutOf, rootOf } from './flow-values.ts';
import { type KeptIn, keepsByPosition, keptValuesOf } from './keeps.ts';

/** Where an extra holder appears: the expression a `clone` wraps, computing `value`. */
export interface ExtraHolder {
  readonly site: NodeOf<string>;
  readonly value: ValueId;
}

/** What a function's call does, where its summary is known. */
export type SummaryAt = (call: FunctionCall) => Summary | undefined;

/**
 * Where the extra holders of the value `holder` holds at `at` appeared (the banner); with `kept`,
 * those kept in it too, where it holds the opened node by what it keeps rather than being it.
 */
export function extraHoldersOf(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  holder: { readonly value: ValueId; readonly at: FlowPosition; readonly kept: boolean },
): readonly ExtraHolder[] {
  const seen = new Set<string>();
  const found = new Map<ValueId, ExtraHolder>();
  const visit = (value: ValueId, at: FlowPosition | undefined) => {
    const key = `${value}@${at === undefined ? '' : `${at.block}.${at.index}`}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    for (const extra of appearedIn(copy, summaryAt, { value, at, visit })) {
      // A handle's clone is the same handle: its state is the holder, which no clone marks; a
      // value holding no node, a part of a holder made of several, holds none of what is copied.
      const type = copy.flow.values[extra.value]?.type;
      if ((type === undefined || !isHandleType(type)) && copy.mayHoldNodes(extra.value)) {
        found.set(extra.value, extra);
      }
    }
  };
  visit(holder.value, holder.at);
  if (holder.kept) {
    keptIn(copy, summaryAt, holder.value, visit);
  }
  return [...found.values()];
}

/**
 * Where the flow kept `opener`'s value, or a part read out of it, before `at` in one of `holders`
 * while the opener lived on past the keep, used after it or still holding at `at`: the second
 * holder's site, as the keep handed it on (a handle keeps into its state); the opener itself kept,
 * a temporary still holding to its statement's end, among them. A value made of it holds it too, so
 * a keep into one counts where that value is a holder, or is kept in one.
 */
export function keptInHolders(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  {
    opener,
    at,
    holders,
  }: {
    readonly opener: ValueId;
    readonly at: FlowPosition;
    readonly holders: readonly CopyHolder[];
  },
): readonly ExtraHolder[] {
  const state = holders.some((holder) => holder.kind === 'kept');
  // A call keeping a value and running code that opens state does both in no order its summary
  // tells, so its own keeps count as made before.
  const before = keepsByPosition(copy, summaryAt).filter(
    ({ position }) => copy.runsBefore(position, at) || positionKey(position) === positionKey(at),
  );
  const isOutOf = (value: ValueId, made: ValueId) =>
    value === made || readOutOf(copy, summaryAt, value).has(made);
  const holdsInto = (into: KeptIn, seen: ReadonlySet<ValueId>): boolean => {
    switch (into.kind) {
      case 'kept':
        return state;
      case 'made':
        return (
          !seen.has(into.into) &&
          (holderValues(holders).some((value) => isOutOf(value, into.into)) ||
            before.some(
              (keep) =>
                isOutOf(keep.value, into.into) &&
                holdsInto(keep.into, new Set([...seen, into.into])),
            ))
        );
      default: {
        if (into.value === opener) {
          return false;
        }
        const type = copy.flow.values[into.value]?.type;
        return type !== undefined && isHandleType(type)
          ? state
          : holderValues(holders).includes(into.value);
      }
    }
  };
  return before.flatMap(({ position, value, into }) => {
    const site = copy.siteOf(value);
    return site !== undefined &&
      !copy.fromClone(value) &&
      copy.mayHoldNodes(value) &&
      isOutOf(value, opener) &&
      (copy.liveAfter(opener, position) || copy.holdsAt(opener, at)) &&
      holdsInto(into, new Set())
      ? [{ site, value }]
      : [];
  });
}

/** How a search goes on from a value, as of a position. */
type Visit = (value: ValueId, at: FlowPosition | undefined) => void;

/** The extra holders `value` itself appeared as, or the values it was handed on from (`visit`). */
function appearedIn(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  {
    value,
    at,
    visit,
  }: { readonly value: ValueId; readonly at: FlowPosition | undefined; readonly visit: Visit },
): readonly ExtraHolder[] {
  // A variable, or a temporary each branch of a choice writes, takes what each write hands it.
  if (copy.flow.values[value]?.kind === 'variable' || copy.writersOf(value).length > 1) {
    return writtenFrom(copy, { value, at, visit });
  }
  const producer = copy.producerOf(value);
  if (producer === undefined) {
    return [];
  }
  const site = copy.siteOf(value);
  const extra = site === undefined ? [] : [{ site, value }];
  const position = copy.positionOf(producer);
  const from = { extra, position, visit };
  switch (producer.op) {
    case 'copy':
      return copyAppeared(copy, producer, from);
    case 'read':
      return readAppeared(copy, producer, from);
    case 'make':
      for (const source of sourcesOf(producer, { flow: copy.flow, summaryOf: summaryAt })) {
        if (source.kind === 'made') {
          visit(source.from, position);
        }
      }
      return [];
    case 'call':
      return callAppeared(copy, summaryAt, { call: producer, extra, visit });
    case 'callValue': {
      // A closure the flow made and calls gives what its summary says, as a function named does.
      const summary = copy.valueCallOf(producer)?.summary;
      const reading = { flow: copy.flow, summaryOf: summaryAt, valueCalled: () => summary };
      return resultAppeared(sourcesOf(producer, reading), from);
    }
    default:
      return [];
  }
}

/** Where a value appeared, as its producer saw it: the holder it is, if one, and how to go on. */
interface Appearing {
  readonly extra: readonly ExtraHolder[];
  readonly position: FlowPosition | undefined;
  readonly visit: Visit;
}

/** A copy's value: a holder of its own out of one holding on, else what it copied (the banner). */
function copyAppeared(
  copy: CopyFlow,
  { from }: OperationOf<'copy'>,
  { extra, position, visit }: Appearing,
): readonly ExtraHolder[] {
  if (copy.heldThroughout(from)) {
    return extra;
  }
  if (
    copy.flow.values[from]?.kind === 'variable' &&
    position !== undefined &&
    copy.holdsAt(from, position)
  ) {
    return extra;
  }
  visit(from, position);
  return [];
}

/** A part read: a holder of its own out of one holding on; a pattern's binding, its subject's. */
function readAppeared(
  copy: CopyFlow,
  read: OperationOf<'read'>,
  { extra, position, visit }: Appearing,
): readonly ExtraHolder[] {
  if (extra.length === 0) {
    // A part a pattern binds: the subject matched is where the value was read.
    visit(read.from, position);
    return [];
  }
  return readHoldsOn(copy, read, position) ? extra : [];
}

/**
 * What the writes of `value` running before `at` handed it on from, each copy's source, and where
 * a part a write reads into it appeared: a temporary a choice's branch reads into is the holder
 * there, a variable a pattern binds its subject's.
 */
function writtenFrom(
  copy: CopyFlow,
  {
    value,
    at,
    visit,
  }: { readonly value: ValueId; readonly at: FlowPosition | undefined; readonly visit: Visit },
): readonly ExtraHolder[] {
  const site = copy.flow.values[value]?.kind === 'temporary' ? copy.siteOf(value) : undefined;
  const extra = site === undefined ? [] : [{ site, value }];
  return copy.writersOf(value).flatMap(({ operation, at: written }) => {
    const before = at === undefined || copy.runsBefore(written, at);
    if (
      !before ||
      (operation.op !== 'read' && operation.op !== 'copy') ||
      operation.into !== value
    ) {
      return [];
    }
    if (operation.op === 'read') {
      return readAppeared(copy, operation, { extra, position: written, visit });
    }
    visit(operation.from, written);
    return [];
  });
}

/** Whether a part `read` reads stays held by what it was read out of past it (the banner). */
function readHoldsOn(
  copy: CopyFlow,
  read: OperationOf<'read'>,
  at: FlowPosition | undefined,
): boolean {
  if (isBehindPart(read.part) || !copy.borrows(read.into)) {
    return true;
  }
  const root = rootOf(copy, read.from);
  return at === undefined || root === undefined || copy.holdsAt(root, at);
}

/**
 * Where a call's result holds what an input holds: at the argument, where the input is that
 * argument's own value and handing it was itself a second holder; else at the call.
 */
function callAppeared(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  {
    call,
    extra,
    visit,
  }: {
    readonly call: OperationOf<'call'>;
    readonly extra: readonly ExtraHolder[];
    readonly visit: Visit;
  },
): readonly ExtraHolder[] {
  // What a requirement's call gives is its own holder of whatever its witness read: no summary
  // says out of which argument, so the fix goes around the call.
  if (call.call.kind !== 'function') {
    return extra;
  }
  const position = copy.positionOf(call);
  // A `clone` makes a holder apart from its argument, a cause of the copy, never a second holder;
  // one handing its source on is none (flow-facts.ts `clonedBy`), its source followed through it.
  if (copy.clonedBy(call.into).includes(call)) {
    return [];
  }
  // An async call's frame holds what it was given until it ends: its future holds each.
  if (isAsyncCall(call)) {
    for (const argument of call.arguments) {
      if (argument.kind === 'value') {
        visit(argument.value, position);
      }
    }
    return [];
  }
  return resultAppeared(sourcesOf(call, { flow: copy.flow, summaryOf: summaryAt }), {
    extra,
    position,
    visit,
  });
}

/**
 * Where a call's result holds what an input holds, its sources as its callee's summary relates
 * them (`callAppeared`).
 */
function resultAppeared(
  sources: readonly ValueSource[],
  { extra, position, visit }: Appearing,
): readonly ExtraHolder[] {
  if (sources.some(({ kind }) => kind === 'unseen')) {
    return extra;
  }
  // What the result holds behind its node relates as the result does: an input's state holding
  // its items holds what the result holds.
  const related = sources.filter(
    (source): source is Extract<ValueSource, { kind: 'result' }> =>
      source.kind === 'result' && source.relation !== 'movedFrom',
  );
  if (related.length === 0) {
    return [];
  }
  // An input reaching the result holds it through its handles: the call made the second holder.
  // A parameter the call leaves out takes a default the callee computes: no holder of the caller's.
  const own = related.flatMap((source) => {
    if (source.relation === 'reachedBy' || !isOwnInput(source)) {
      return [undefined];
    }
    return source.argument === undefined ? [] : [source.argument];
  });
  if (own.some((argument) => argument === undefined)) {
    return extra;
  }
  for (const argument of own) {
    if (argument !== undefined) {
      visit(argument, position);
    }
  }
  return [];
}

/**
 * Follows what was kept in `holder` (the banner): the arguments a call keeps in the argument
 * `holder` roots, and the values written into a place it roots.
 */
function keptIn(copy: CopyFlow, summaryAt: SummaryAt, holder: ValueId, visit: Visit): void {
  for (const { operations } of copy.flow.blocks) {
    for (const operation of operations) {
      const at = copy.positionOf(operation);
      for (const value of keptBy(copy, summaryAt, operation, holder)) {
        visit(value, at);
      }
    }
  }
}

/** The values `operation` keeps in `holder`, a value of the flow or state it roots (keeps.ts). */
function keptBy(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  operation: Operation,
  holder: ValueId,
): readonly ValueId[] {
  return keptValuesOf(copy, summaryAt, operation).flatMap(({ value, into }) =>
    (into.kind === 'value' && into.value === holder) ||
    (into.kind === 'kept' && into.root === holder)
      ? [value]
      : [],
  );
}
