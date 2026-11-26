/** Running programs that narrow, for what they give. */

import { decodeJson } from '../../../../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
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
} = checkerDiagnostics;

/** The codes `source`, a module, is reported with. */
export function codes(source: string): readonly number[] {
  return reported(source).codes;
}

/** What `main` gives for `body` beside `declarations`, run as a `String`. */
export function gives(body: string, declarations = ''): Promise<unknown> {
  return mainGives('String', body, declarations);
}

/**
 * What a `live` `main` giving a `String` gives, written as the lines under its head after
 * `imports`, with `modules` beside it by path.
 */
export async function givesImporting(
  imports: string,
  modules: Readonly<Record<string, string>>,
  body: readonly string[],
): Promise<unknown> {
  const main = [
    imports,
    'live async fn main() -> String:',
    ...body.map((line) => `  ${line}`),
  ].join('\n');
  const state = await startToEnd(testRuntime(), compiledEncoded(main, modules));
  return state.kind === 'finished' ? decodeJson(String(state.outcome)) : state;
}
