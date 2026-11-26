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
  unknownField: { code: unknownField },
  readOnlyPart: { code: readOnlyPart },
} = checkerDiagnostics;

/** An enum variant facts are tested on (proposal 19, Rule 3), and a struct holding one. */
export const decision = [
  'enum Decision:',
  '  Approved',
  '  Rejected(by: String, reason: String)',
  '  Pending(since: Int, note: Int?)',
  'struct Case:',
  '  d: Decision',
  '',
].join('\n');

/**
 * The codes `body`, the lines of a function taking `parameter` and giving a `String`, reports
 * beside `decision` and two callees that may change a `Decision` (`take(&x)`, `x.reset()`).
 */
export function decisionReported(parameter: string, ...body: readonly string[]): readonly number[] {
  const callees = 'fn take(x: &Decision): x = Approved\nfn reset(self: &Decision): self = Approved';
  const lines = body.map((line) => `  ${line}`).join('\n');
  return codes(`${decision}${callees}\nfn f(${parameter}) -> String:\n${lines}\n`);
}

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
