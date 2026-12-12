/**
 * Which parameters an entry owns, their values handed over by the call (proposal 25B, rule 3;
 * definition/instructions/calls.ts `handed`): a `mut` or `esc` one, whose callee changes or keeps
 * its own holder of the value, so a caller passing its last use hands it over instead of keeping a
 * second holder. The one rule the callee's frame (frame-variables.ts) and its callers
 * (calls/emit-call.ts) read, so the two always agree on a code entry.
 *
 * - **Never one a call may leave out:** its prologue owns a copy of what the call gave, or its
 *   default's value, on every path (§6.1), so the argument stays borrowed.
 * - **Never a rest parameter's,** which takes no word (§6.1), nor an extern's: a native holds what
 *   it keeps itself (§5.5), so its every argument is borrowed.
 */

import type { Argument } from '../../../definition/instructions/calls.ts';
import type { Register } from '../../../definition/operands.ts';
import type { NestedParameter } from '../../checker/check.ts';
import type { Passing } from '../../checker/types/type/functions/passing.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeWriter } from './code/code-writer.ts';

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

/**
 * `register`'s value handed over to a call (definition/instructions/calls.ts `handed`): moved in
 * where nothing reads it again, else copied (`CodeWriter.take`).
 */
export function handedArgument(
  code: Pick<CodeWriter, 'take'>,
  register: Register,
  span: AnchoredSpan,
): Argument {
  return { kind: 'handed', register: code.take(register, span) };
}
