/**
 * The kind lowering gives the entries it writes (docs/arch/definition.md, "Frames"): an entry whose
 * body may wait runs in its function's kind (§9.1), concrete in every instance, since a function
 * generic over its mark is compiled once per mark it is used at, the mark an instance's type
 * argument; one whose body never waits is simple, callable from either kind.
 *
 * An async lambda given no kind in code of either kind has no kind of its own to wait in; it waits
 * in memory, as live code, which is what a host starting such code runs it as.
 */

import type { CodeMode } from '../../../definition/tables/functions.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { persistenceOf } from '../../checker/types/type/mark-orders.ts';

/** The mode of an entry whose body may wait when `isAsync`, of a function of kind `kind`. */
export function codeModeOf(isAsync: boolean, kind: Type): CodeMode {
  if (!isAsync) {
    return 'simple';
  }
  return persistenceOf(kind) ?? 'live';
}
