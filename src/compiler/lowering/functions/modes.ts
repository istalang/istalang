/**
 * The mode lowering gives the entries it writes (docs/arch/definition.md, "Frames"): an entry whose
 * body may wait runs in its function's mark (§9.1), concrete in every instance, since a function
 * generic over its mark is compiled once per mark it is used at, the mark an instance's type
 * argument; one whose body never waits is simple, callable from either kind.
 *
 * An async lambda given no mark in code of either kind has no mark of its own to wait in; it waits
 * in memory, as live code, which is what a host starting such code runs it as.
 */

import type { CodeMode } from '../../../foundation/language/well-known/marks.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import {
  type FunctionInstance,
  substitutionOf,
} from '../../checker/surface/calls/witness-closing/index.ts';
import { markOfFunction } from '../../checker/types/marks/function-marks.ts';
import { concreteModeOf } from '../../checker/types/type/functions/code-marks.ts';
import type { Type } from '../../checker/types/type/index.ts';
import type { Lowering } from '../context.ts';

/** The mode of an entry whose body may wait when `isAsync`, of a function of mark `mark`. */
export function entryModeOf(isAsync: boolean, mark: Type): CodeMode {
  if (!isAsync) {
    return 'simple';
  }
  const mode = concreteModeOf(mark) ?? unreachable('A mark variable is left in an instance.');
  return mode === 'simple' ? 'live' : mode;
}

/** The kind of `instance`'s code: its function's, as the instance's type arguments make it. */
export function instanceKind({ checker, tables }: Lowering, instance: FunctionInstance): Type {
  return tables.declared.concreteIn(
    substitutionOf(instance),
    markOfFunction(checker, instance.declaration),
  );
}
