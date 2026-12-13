/**
 * A test's audit of every holder count as an instance commits (proposal 25B, rule 3): each node's
 * and each counted run object's count must be the number of holders that hold it, as reading the
 * snapshot back would count them (holdings.ts). A missed hold lets a write change in place what
 * another holder sees; a missed let-go keeps a disposable alive. Either shows here, where nothing
 * runs and every frame stands parked with its registers, whether or not a program's result shows
 * it.
 *
 * - A node may count more holders than the snapshot shows, never fewer: the state of a shared struct
 *   whose handle reaches no disposable is never let go (proposal 25B, rule 3), so a node it held
 *   stays counted after the handle is gone, which costs a copy, never a value. A counted run object
 *   counts exactly its holders, since what holds one is counted itself.
 * - A pinned node is held for good and counts no holder; a disposed object counts nothing; a node
 *   of a plain type (an enum's bare tag) is never counted, as nothing writes into it.
 * - Only what holders reach is audited: a node a stale borrow alone reads is no one's. Holders reach
 *   a node as a snapshot's values do (write.ts `tallied`), from the holdings alone.
 */

import { lifetimeOf } from '../../../../definition/tables/type-facts.ts';
import type { RunType } from '../../../../definition/tables/types.ts';
import { holdersOf } from '../../../../definition/values/builders.ts';
import { type CompositeValue, childValues } from '../../../../definition/values/values.ts';
import { RunObject } from '../../../run/objects/run-object.ts';
import type { Run } from '../../../run/run.ts';
import { heldBy, heldByRun } from './holdings.ts';
import { tallied, tally, type Written } from './write.ts';

/** Throws, naming each, where a count of `run`'s differs from what holds it; `written` its header. */
export function auditCounts(run: Run, written: Written): void {
  const { objects } = tally(run, written);
  // Holders reach a node as a snapshot's values do, from the holdings rather than all it writes.
  const holders = new Map<CompositeValue | RunObject, number>();
  const heldObject = (object: RunObject) => holders.set(object, (holders.get(object) ?? 0) + 1);
  for (const held of [...heldByRun(run), ...objects.flatMap((object) => heldBy(run, object))]) {
    if (held !== undefined) {
      tallied(held, holders, heldObject);
    }
  }
  const wrong = [...holders].flatMap(([held, count]) => {
    const counted = countOf(run.tables.types, held);
    const right =
      counted === undefined || (held instanceof RunObject ? counted === count : counted >= count);
    return right ? [] : [`${describe(held)} counts ${counted} holders, where ${count} hold it`];
  });
  if (wrong.length > 0) {
    throw new Error(`Holder counts at a commit differ from what holds them: ${wrong.join('; ')}.`);
  }
}

/**
 * `held`'s count of holders; none to audit for a pinned node or one of a plain type of `types`, or
 * for an uncounted or disposed object.
 */
function countOf(types: readonly RunType[], held: CompositeValue | RunObject): number | undefined {
  if (held instanceof RunObject) {
    return held.counted && !held.disposed ? holdersOf(held) : undefined;
  }
  const plain =
    (held.kind === 'struct' || held.kind === 'variant') &&
    lifetimeOf(types, { kind: 'named', type: held.type }) === 'plain';
  const count = holdersOf(held);
  return plain || count === Number.POSITIVE_INFINITY ? undefined : count;
}

function describe(held: CompositeValue | RunObject): string {
  return held instanceof RunObject
    ? `${held.constructor.name} ${held.object}`
    : `a ${held.kind} of ${childValues(held).length} parts`;
}
