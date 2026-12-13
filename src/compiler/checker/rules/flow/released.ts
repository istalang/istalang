/**
 * What an operation lets go of, as the checker's rules read it (the lifetime analysis, the copy
 * demands' holder ends and disposals):
 *
 * - **A release** lets go of its values and the reads of variables at a name it lists, the latter
 *   ending there where lowering lets go of them (surface/flow/releases.ts).
 * - **An async call's frame** holds what the call was given until the flow awaits its future to its
 *   value, alone, or drops it (proposal 25B, rule 3's table); a `select` ends only the futures its
 *   own cases made, so a future awaited beside others may run on.
 */

import type { Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';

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
