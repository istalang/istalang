/**
 * Copy events (proposal 25B, rules 1 and 2): an opening of a node with two holders or more where
 * not all but one came from `clone`. The `nodes` grain records who may hold each node an operation
 * opens (lifetimes/analysis/copy-openings.ts); this decides who still holds there, off the flow
 * (flow-facts.ts).
 *
 * - **Still holding** at an opening: a variable alive after it or held the whole run, a temporary
 *   holding its value (no borrowing read), state the flow doesn't own; the opener itself, which is
 *   written.
 * - **Holding the node:** what the `nodes` grain finds holding it, as found; where the demand stands
 *   is blame's (blame.ts).
 * - **Code run unseen** opens state other code reaches: its opener is that state, one holder, and
 *   its other holders are the values the flow read of state, as the `nodes` grain finds them. A
 *   disposal is such code, where holders/disposals.ts says one runs.
 * - **Caused:** an opening every holder of which but one came from `clone` copies with a cause, a
 *   copy the language server marks, at the write and at the `clone`s.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { CopiedBy } from '../../diagnostics/copies.ts';
import type { ValueId } from '../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import type { CopyHolder, CopyOpening, OpeningAt } from '../lifetimes/analysis/copy-openings.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';
import { originOf } from './flow-values.ts';
import { disposesAt, lettingGoAt } from './holders/disposals.ts';
import { isAsyncCall } from './holders/holder-ends.ts';

/** An opening and its holders there, as the demands read it. */
export interface CopyEvent {
  readonly opening: CopyOpening;
  readonly at: FlowPosition;
  /** The node copying: the write, the call, or where a disposal may run. */
  readonly site: NodeOf<string>;
  /** The holders still holding, the opener first. */
  readonly holders: readonly CopyHolder[];
  /** Whether the copy is caused: all its holders but one came from `clone`. */
  readonly caused: boolean;
  readonly by: CopiedBy;
}

/**
 * The copy events among `openings`, of `copy`'s flow: those copying with or without a cause, a
 * disposal's only where one runs (holders/disposals.ts).
 */
export function copyEventsOf(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  openings: readonly CopyOpening[],
): readonly CopyEvent[] {
  return openings.flatMap((opening) => {
    const at = positionOf(copy, opening.at);
    return at === undefined ||
      (opening.by === 'disposal' && !disposesAt(copy, summaryAt, { opening, at }))
      ? []
      : eventOf(copy, opening, at);
  });
}

/** Where `at` stands in `copy`'s flow: an operation's position, or past a block's last one. */
function positionOf(copy: CopyFlow, at: OpeningAt): FlowPosition | undefined {
  if (at.kind === 'operation') {
    return copy.positionOf(at.operation);
  }
  const block = copy.flow.blocks.indexOf(at.block);
  return block < 0 ? undefined : { block, index: at.block.operations.length };
}

/** The node an opening made at `at` copies at: its operation's, or its exit's. */
function siteOf(at: OpeningAt): NodeOf<string> {
  if (at.kind === 'operation') {
    return at.operation.site;
  }
  const { exit } = at.block;
  return exit.kind === 'return' ? exit.site : unreachable('An opening at an exit not returning.');
}

/** The event `opening` makes at `at`, none where it copies nothing. */
function eventOf(copy: CopyFlow, opening: CopyOpening, at: FlowPosition): readonly CopyEvent[] {
  const holders = [opening.opener, ...otherHolders(copy, opening, at)];
  if (holders.length < 2) {
    return [];
  }
  const uncloned = holders.filter(
    (holder) => !(holder.kind === 'value' && copy.fromClone(holder.value)),
  );
  const site = siteOf(opening.at);
  return [{ opening, at, site, holders, caused: uncloned.length < 2, by: copiedByOf(opening) }];
}

/** The values among `holders`, the opener's among them where it is one. */
export function holderValues(holders: readonly CopyHolder[]): readonly ValueId[] {
  return holders.flatMap((holder) => (holder.kind === 'value' ? [holder.value] : []));
}

/** The holders of what `opening` opens at `at` beside its opener, still holding there. */
function otherHolders(
  copy: CopyFlow,
  opening: CopyOpening,
  at: FlowPosition,
): readonly CopyHolder[] {
  // What a disposal's release or exit lets go of holds nothing as it runs.
  const lettingGo = opening.by === 'disposal' ? lettingGoAt(copy, at) : [];
  return opening.holders.flatMap((holder) =>
    !(holder.kind === 'value' && lettingGo.includes(holder.value)) && holdsAt(copy, holder, at)
      ? [holder]
      : [],
  );
}

/**
 * Whether `holder`, another than the opener, still holds a node at `at` (holders/holder-ends.ts): a
 * value that may hold one, a function value, holding what it captured (a cursor its items), or a
 * future, whose frame holds what its call was given.
 */
function holdsAt(copy: CopyFlow, holder: CopyHolder, at: FlowPosition): boolean {
  return holder.kind === 'kept' || (mayHold(copy, holder.value) && copy.holdsAt(holder.value, at));
}

/** Whether `value` may hold a node (`holdsAt`). */
function mayHold(copy: CopyFlow, value: ValueId): boolean {
  return (
    copy.mayHoldNodes(value) ||
    copy.flow.values[value]?.type?.kind === 'function' ||
    isAsyncCall(originOf(copy, value))
  );
}

/** What copies in an opening. */
function copiedByOf({ by, at }: CopyOpening): CopiedBy {
  if (by !== 'operation') {
    return by;
  }
  return at.kind === 'operation' && at.operation.op === 'write' ? 'write' : 'call';
}
