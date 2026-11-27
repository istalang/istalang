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
  letNeverReassigned: { code: letNeverReassigned },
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
  return codes(`${decision}${callees}\n${fn(parameter, 'String', ...body)}`);
}

/** The codes `source`, a module, is reported with. */
export function codes(source: string): readonly number[] {
  return reported(source).codes;
}

/**
 * The codes `source` is reported with but 5009, a `let` never reassigned, which programs written to
 * test a `let`'s narrowing don't mean to avoid.
 */
export function codesButUnassigned(source: string): readonly number[] {
  return codes(source).filter((code) => code !== letNeverReassigned);
}

/** The lines of `fn f(<params>) -> <result>` with `body` indented under it. */
export function fn(params: string, result: string, ...body: readonly string[]): string {
  return `fn f(${params}) -> ${result}:\n${body.map((line) => `  ${line}`).join('\n')}\n`;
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
