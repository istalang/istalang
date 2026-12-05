/**
 * The kind lowering gives the entries it writes (docs/arch/definition.md, "Frames"): an entry whose
 * body may wait runs in its function's kind (§9.1), concrete in every instance, since a function
 * generic over its mark is compiled once per mark it is used at, the mark an instance's type
 * argument; one whose body never waits is simple, callable from either kind.
 *
 * An async lambda given no kind in code of either kind has no kind of its own to wait in; it waits
 * in memory, as live code, which is what a host starting such code runs it as.
 */

import type { CodeMode } from '../../../foundation/language/well-known/marks.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { concreteModeOf } from '../../checker/types/type/functions/code-kinds.ts';
import type { Type } from '../../checker/types/type/index.ts';

/** The mode of an entry whose body may wait when `isAsync`, of a function of kind `kind`. */
export function entryModeOf(isAsync: boolean, kind: Type): CodeMode {
  if (!isAsync) {
    return 'simple';
  }
  const mode = concreteModeOf(kind) ?? unreachable('A kind variable is left in an instance.');
  return mode === 'simple' ? 'live' : mode;
}
