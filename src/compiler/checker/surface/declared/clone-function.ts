/**
 * The prelude's `clone` (§19; proposal 25B, rule 2), as the checker's surface (check.ts), its rules
 * and lowering read it: an O(1) share whose result is a holder of its own, marking the copy a later
 * write pays as caused. One rule names it, its well-known name, and every reader asks it here.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Checker } from '../../check.ts';
import type { OperationOf } from '../flow/flow-ir.ts';

/** Whether `declaration` is the prelude's `clone`. */
export function isCloneFunction(
  checker: Pick<Checker, 'languageFunctions'>,
  declaration: FunctionDeclaration,
): boolean {
  return checker
    .languageFunctions(wellKnown.clone.role, wellKnown.clone.name)
    .includes(declaration);
}

/** Whether `call` calls the prelude's `clone`. */
export function isCloneCall(
  checker: Pick<Checker, 'languageFunctions'>,
  call: OperationOf<'call'>,
): boolean {
  return call.call.kind === 'function' && isCloneFunction(checker, call.call.function);
}
