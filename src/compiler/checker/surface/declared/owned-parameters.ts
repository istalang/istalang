/**
 * Which parameters a function owns, their values handed over by the call (proposal 25B, rule 3;
 * definition/instructions/calls.ts `handed`): a `mut` or `esc` one, whose callee changes or keeps
 * its own holder of the value, so a caller passing its last use hands it over instead of keeping a
 * second holder. The one rule lowering's frames and calls and the checker's copy demands read.
 *
 * - **Never one a call may leave out:** its prologue owns a copy of what the call gave, or its
 *   default's value, on every path (§6.1), so the argument stays borrowed.
 * - **Never a rest parameter's,** which takes no word (§6.1), nor an extern's: a native holds what
 *   it keeps itself (§5.5), so its every argument is borrowed.
 */

import type { NestedParameter } from '../../check.ts';
import type { Passing } from '../../types/type/functions/passing.ts';

/** Whether a call passing `passing` hands its argument over (the banner). */
export function handsOver(passing: Passing): boolean {
  return passing.kind === 'value' && (passing.mut || passing.esc);
}

/**
 * Whether a call may leave `parameter` out, the prologue computing it: one with a default, or an
 * array's rest parameter, empty without its items (§6.1, §6.4).
 */
export function mayBeLeftOut(parameter: NestedParameter): boolean {
  return (
    parameter.passing.kind === 'value' &&
    (parameter.node.defaultValue !== undefined || parameter.rest?.kind === 'array')
  );
}

/** Whether a code entry owns `parameter`, its call handing its value over (the banner). */
export function ownsParameter(parameter: NestedParameter): boolean {
  return handsOver(parameter.passing) && parameter.rest === undefined && !mayBeLeftOut(parameter);
}
