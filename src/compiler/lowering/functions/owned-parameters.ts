/**
 * An argument a call hands over to a parameter its callee owns (checker/surface/declared/
 * owned-parameters.ts): its register moved in where nothing reads it again, else copied.
 */

import type { Argument } from '../../../definition/instructions/calls.ts';
import type { Register } from '../../../definition/operands.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeWriter } from './code/code-writer.ts';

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
