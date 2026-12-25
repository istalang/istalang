/**
 * The functions the language treats specially, by their well-known names (§19), as the checker's
 * surface (check.ts), its rules and lowering read them. One rule names each, and every reader asks
 * it here:
 *
 * - The prelude's `clone` (proposal 25B, rule 2): an O(1) share whose result is a holder of its
 *   own, marking the copy a later write pays as caused.
 * - The prelude's `op_index` of an `Array` and of a `Map`, its externs: reading one gives a value
 *   the container holds, where a type's own `op_index` computes what it gives.
 * - The prelude's `annotation` (§5.5): a call the compiler decides from its type arguments, so it
 *   calls nothing (rules/flow/build/expressions/calls.ts); its body is a call of itself.
 */

import { operatorFunctions } from '../../../../foundation/language/well-known/implicit-calls.ts';
import {
  type WellKnownDeclaration,
  wellKnown,
} from '../../../../foundation/language/well-known/index.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Checker } from '../../check.ts';
import type { OperationOf } from '../flow/flow-ir.ts';

/** Whether `declaration` is the well-known function `known`, one of its overloads. */
export function isLanguageFunction(
  checker: Pick<Checker, 'languageFunctions'>,
  known: WellKnownDeclaration,
  declaration: FunctionDeclaration,
): boolean {
  return checker.languageFunctions(known.role, known.name).includes(declaration);
}

/** Whether `declaration` is the prelude's `clone`. */
export function isCloneFunction(
  checker: Pick<Checker, 'languageFunctions'>,
  declaration: FunctionDeclaration,
): boolean {
  return isLanguageFunction(checker, wellKnown.clone, declaration);
}

/** Whether `declaration` is one of the prelude's extern `op_index`, an `Array`'s or a `Map`'s. */
export function isElementRead(
  checker: Pick<Checker, 'languageFunctions'>,
  declaration: FunctionDeclaration,
): boolean {
  return (
    declaration.isExtern &&
    isLanguageFunction(checker, { role: 'prelude', name: operatorFunctions.index }, declaration)
  );
}

/** Whether `call` calls the prelude's `clone`. */
export function isCloneCall(
  checker: Pick<Checker, 'languageFunctions'>,
  call: OperationOf<'call'>,
): boolean {
  return call.call.kind === 'function' && isCloneFunction(checker, call.call.function);
}
