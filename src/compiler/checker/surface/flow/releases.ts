/**
 * What a flow's operations let go of (§16, proposal 25B, rule 3), one home for lowering
 * (lowering/flow/life-ends.ts) and the checker's rules (the lifetime analysis, the copy demands'
 * holder ends and disposals):
 *
 * - **A release** lets go of its values and the reads of variables at a name it lists; such a read
 *   whose type may reach a disposable ends there, where any other value ends at its last use.
 * - **An async call's frame** holds what the call was given until the flow awaits its future to its
 *   value, alone, or drops it (rule 3's table); a `select` ends only the futures its own cases
 *   made, so a future awaited beside others may run on.
 */

import type { FlowFunction, Operation, OperationOf, ValueId } from './flow-ir.ts';

/**
 * Where each of `flow`'s reads of a variable at a name ends that `reachesDisposable`: the release
 * listing it; one that reaches none ends at its last use, and is no key.
 */
export function namedReadEndsOf(
  flow: FlowFunction,
  reachesDisposable: (value: ValueId) => boolean,
): ReadonlyMap<ValueId, OperationOf<'release'>> {
  const ends = new Map<ValueId, OperationOf<'release'>>();
  for (const { operations } of flow.blocks) {
    for (const operation of operations) {
      if (operation.op === 'release') {
        for (const read of operation.namedReads.filter(reachesDisposable)) {
          ends.set(read, operation);
        }
      }
    }
  }
  return ends;
}

/** What `release` lets go of: its values and the reads of variables at a name it lists. */
export function lettingGoOf(release: OperationOf<'release'>): readonly ValueId[] {
  return [...release.values, ...release.namedReads];
}

/** The futures whose async frames `operation` ends (the banner): awaited alone, or dropped. */
export function framesEndedBy(operation: Operation): readonly ValueId[] {
  switch (operation.op) {
    case 'suspend':
      return operation.awaited.length === 1 ? operation.awaited : [];
    case 'release':
      return operation.reason === 'drop' ? operation.values : [];
    default:
      return [];
  }
}
