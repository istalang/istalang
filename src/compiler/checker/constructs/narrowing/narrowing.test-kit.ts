/** Running programs that narrow, for what they give. */

import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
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

/** The codes `source`, a module, is reported with. */
export function codes(source: string): readonly number[] {
  return reported(source).codes;
}

/** The lines of `fn f(<params>) -> <result>` with `body` indented under it. */
export function fn(params: string, result: string, ...body: readonly string[]): string {
  return `fn f(${params}) -> ${result}:\n${body.map((line) => `  ${line}`).join('\n')}\n`;
}

/** What `main` gives for `body` beside `declarations`, run as a `String`. */
export function gives(body: string, declarations = ''): Promise<unknown> {
  return mainGives('String', body, declarations);
}
