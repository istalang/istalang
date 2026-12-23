/**
 * Copy events (proposal 25B, rules 1 and 2): an opening of a node with two holders or more where
 * not all but one came from `clone`. The `nodes` grain records who may hold each node an operation
 * opens (lifetimes/analysis/copy-openings/index.ts); this decides who still holds there, off the
 * flow (flow-facts.ts).
 *
 * - **Still holding** at an opening: a variable alive after it or held the whole run, a temporary
 *   holding its value (no borrowing read), state the flow doesn't own; the opener itself, which is
 *   written.
 * - **Holding the node:** what the `nodes` grain finds holding it, as found; where the demand stands
 *   is blame's (blame.ts).
 * - **Code run unseen** opens state other code reaches: its opener is that state, one holder, and
 *   its other holders are the values the flow read of state, as the `nodes` grain finds them. A
 *   disposal is such code, where holders/disposals.ts says one runs.
 * - **Caused:** an opening copies with a cause, a copy the language server marks, at the write and
 *   at the `clone`s, where a `clone` stands between the opener and each other holder: every one
 *   is a clone partner, found through `clone`s alone, each of which copies (none handing its source
 *   on); a holder the grain finds plainly shares with the opener whatever it came from. A test
 *   build's `clone` copies at once, so it passes `a = xs; b = clone(xs); b.push(…)` and `v.rows =
 *   clone(base); v.rows[0].push(…)`, and fails `b = clone(xs); d = b; b.push(…)`, `h = g[0]` of a
 *   clone `g` then `g[0].push(…)`, and `x = clone(base); base.push(x[0]); x[0].push(…)`; an
 *   uncaused copy's demands name only the holders no `clone` stands apart from.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { CopiedBy } from '../../diagnostics/copies.ts';
import type { ValueId } from '../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import type { CopyOpening, OpeningAt } from '../lifetimes/analysis/copy-openings/copy-record.ts';
import type { ClonePartner, CopyHolder } from '../lifetimes/analysis/copy-openings/holders.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';
import { disposesAt, lettingGoAt } from './holders/disposals.ts';

/** An opening and its holders there, as the demands read it. */
export interface CopyEvent {
  readonly opening: CopyOpening;
  readonly at: FlowPosition;
  /** The node copying: the write, the call, or where a disposal may run. */
  readonly site: NodeOf<string>;
  /** The holders still holding, the opener first: an uncaused copy's, those sharing with it. */
  readonly holders: readonly CopyHolder[];
  /** Whether the copy is caused: a `clone` stands between the opener and each other holder. */
  readonly caused: boolean;
  /** The values the `clone`s its clone partners share through gave, causes beside its holders'. */
  readonly clones: readonly ValueId[];
  readonly by: CopiedBy;
}

/**
 * The copy events among `openings`, of `copy`'s flow: those copying with or without a cause, a
 * disposal's only where one runs (holders/disposals.ts). They come by their block's number, as the
 * builder made it, whatever order the analysis ran in: of the demands at one place, a report keeps
 * the last.
 */
export function copyEventsOf(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  openings: readonly CopyOpening[],
): readonly CopyEvent[] {
  return openings
    .flatMap((opening) => {
      const at = positionOf(copy, opening.at);
      return at === undefined ||
        (opening.by === 'disposal' && !disposesAt(copy, summaryAt, { opening, at }))
        ? []
        : eventOf(copy, opening, at);
    })
    .toSorted(({ at: first }, { at: second }) =>
      first.block === second.block ? first.index - second.index : first.block - second.block,
    );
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
  const { opener } = opening;
  const holding = (holder: CopyHolder) => stillHolds(copy, opening, holder, at);
  const others = opening.holders.filter(holding);
  const partners = opening.partners.filter(({ holder }) => holding(holder));
  if (others.length + partners.length === 0) {
    return [];
  }
  const sharing = [
    ...others,
    ...partners.filter((partner) => !copiedByClones(copy, partner)).map(({ holder }) => holder),
  ];
  const caused = sharing.length === 0;
  const all = [...others, ...partners.map(({ holder }) => holder)];
  const holders = [opener, ...(caused ? all : sharing)];
  const clones = [...new Set(partners.flatMap(({ via }) => via))];
  const site = siteOf(opening.at);
  return [{ opening, at, site, holders, caused, clones, by: copiedByOf(opening) }];
}

/** Whether every `clone` `partner` shares through copies, none handing its source on. */
function copiedByClones(copy: CopyFlow, { via }: ClonePartner): boolean {
  return via.length > 0 && via.every((value) => copy.clonedBy(value).length > 0);
}

/** The values among `holders`, the opener's among them where it is one. */
export function holderValues(holders: readonly CopyHolder[]): readonly ValueId[] {
  return holders.flatMap((holder) => (holder.kind === 'value' ? [holder.value] : []));
}

/** Whether `holder`, of what `opening` opens at `at` beside its opener, still holds there. */
function stillHolds(
  copy: CopyFlow,
  opening: CopyOpening,
  holder: CopyHolder,
  at: FlowPosition,
): boolean {
  // What a disposal's release or exit lets go of holds nothing as it runs.
  const lettingGo = opening.by === 'disposal' ? lettingGoAt(copy, at) : [];
  return (
    !(holder.kind === 'value' && lettingGo.includes(holder.value)) && holdsAt(copy, holder, at)
  );
}

/** Whether `holder`, another than the opener, still holds at `at` (holders/holder-ends.ts). */
function holdsAt(copy: CopyFlow, holder: CopyHolder, at: FlowPosition): boolean {
  return holder.kind === 'kept' || copy.holdsAt(holder.value, at);
}

/** What copies in an opening. */
function copiedByOf({ by, at }: CopyOpening): CopiedBy {
  if (by !== 'operation') {
    return by;
  }
  return at.kind === 'operation' && at.operation.op === 'write' ? 'write' : 'call';
}
