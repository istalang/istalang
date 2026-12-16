/** What narrowing's tests write: the codes they expect, and a function `f` of a body. */

import { blockUnder } from '../../../parser/parse.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

/**
 * The codes narrowing's tests expect: an operand's operator or a value's fit refused, a test
 * decided, a case no value reaches.
 */
export const {
  operatorTypes: { code: operatorTypes },
  typeMismatch: { code: typeMismatch },
  decidedCondition: { code: decidedCondition },
  heldNoValue: { code: heldNoValue },
  unreachableCase: { code: unreachableCase },
  unknownField: { code: unknownField },
  readOnlyPart: { code: readOnlyPart },
  letNeverReassigned: { code: letNeverReassigned },
} = checkerDiagnostics;

/** The lines of `fn f(<params>) -> <result>` with `body` indented under it. */
export function fn(params: string, result: string, ...body: readonly string[]): string {
  return `${blockUnder(`fn f(${params}) -> ${result}:`, body.join('\n'))}\n`;
}
