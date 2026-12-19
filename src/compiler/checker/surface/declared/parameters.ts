/**
 * How later phases and tools read a declared function's parameters: which positions reach and its
 * signature shows, all but the hidden ones (`SignatureParameter.hidden`); and which it owns, their
 * values handed over by the call (proposal 25B, rule 3; definition/instructions/calls.ts `handed`):
 * a `mut` or `esc` one, whose callee changes or keeps its own holder of the value, so a caller
 * passing its last use hands it over instead of keeping a second holder. The one rule lowering's
 * frames and calls and the checker's copy demands read.
 *
 * - **One a call may leave out too:** the call hands over what it gives; its prologue computes
 *   the default only where it gives none (§6.1), so the parameter owns its value on every path.
 * - **Never a rest parameter's,** which takes no word (§6.1), nor an extern's: a native holds what
 *   it keeps itself (§5.5), so its every argument is borrowed.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Checker, NestedParameter, SignatureParameter } from '../../check.ts';
import type { Passing } from '../../types/type/functions/passing.ts';

/** Whether a call passing `passing` hands its argument over (the banner). */
export function handsOver(passing: Passing): boolean {
  return passing.kind === 'value' && (passing.mut || passing.esc);
}

/** Whether a code entry owns `parameter`, its call handing its value over (the banner). */
export function ownsParameter(parameter: NestedParameter): boolean {
  return handsOver(parameter.passing) && parameter.rest === undefined;
}

/** A parameter a signature shows, with its index among all of them (`Checker.parametersOf`). */
export interface ShownParameter extends SignatureParameter {
  /** What a table over every parameter, such as `parameterDefaultsOf`, is indexed by. */
  readonly index: number;
}

/** The parameters of `declaration` positions reach and its signature shows: all but the hidden. */
export function shownParametersOf(
  checker: Pick<Checker, 'parametersOf'>,
  declaration: FunctionDeclaration,
): readonly ShownParameter[] {
  return checker
    .parametersOf(declaration)
    .flatMap((parameter, index) => (parameter.hidden ? [] : [{ ...parameter, index }]));
}
