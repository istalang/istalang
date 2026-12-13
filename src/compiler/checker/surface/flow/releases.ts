/**
 * Where a flow's reads of variables at a name end (§16, proposal 25B, rule 3), the one rule lowering
 * (lowering/flow/life-ends.ts) and the lifetime analysis (its nodes) read: such a read whose type
 * may reach a disposable ends at the release listing it, where any other value ends at its last use.
 */

import type { FlowFunction, OperationOf, ValueId } from './flow-ir.ts';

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
