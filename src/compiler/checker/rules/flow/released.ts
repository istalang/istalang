/**
 * What a release lets go of, as the checker's rules read it (the lifetime analysis's disposals, the
 * copy demands' holder ends and disposals): its values and the reads of variables at a name it
 * lists, the latter ending there where lowering lets go of them (surface/flow/releases.ts).
 */

import type { OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';

/** What `release` lets go of: its values and the reads of variables at a name it lists. */
export function lettingGoOf(release: OperationOf<'release'>): readonly ValueId[] {
  return [...release.values, ...release.namedReads];
}
