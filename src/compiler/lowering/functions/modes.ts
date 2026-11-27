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
import { awaitedOf } from '../../checker/types/type/functions/futures.ts';
import type { FunctionType, Type } from '../../checker/types/type/index.ts';
import { persistenceOf } from '../../checker/types/type/mark-orders.ts';
import type { LoweringChecker } from '../declared-types.ts';

/** The mode of an entry whose body may wait when `isAsync`, of a function of kind `kind`. */
export function codeModeOf(isAsync: boolean, kind: Type): CodeMode {
  if (!isAsync) {
    return 'simple';
  }
  return persistenceOf(kind) ?? 'live';
}

/**
 * The kind an entry built as a function of `type` waits in: that of the future it gives, which a
 * simple function type's mark doesn't say; its mark where it gives none.
 */
export function builtKindOf(checker: LoweringChecker, type: FunctionType): Type {
  return awaitedOf(checker, type.result)?.mode ?? type.mark;
}
