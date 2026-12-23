/**
 * What an alias resolves to through the checker's own API: no target for an overloaded name, no
 * start key of its own, and one answer whichever query comes first. Its language rules are
 * conformance tests (test/conformance/05-declarations/05-annotations/).
 */
import { expect, it } from 'vitest';
import { definitionOf } from '../../../../../../test/main-runs.test-kit.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';

it('rejects an overloaded target even when exactly one signature matches', () => {
  const main = `fn pick(n: String) -> String: n
fn pick(n: Int) -> Int: n
@AliasFor{"pick"} fn other(n: Int) -> Int`;
  const program = stdProgramOf({ main });
  const checker = checkProgram(program);
  const module = idOf('main');
  const [alias] = checker.topLevelFunctions(module, 'other');
  expect(alias && checker.functionAliasOf(alias)).toBeUndefined();
  expect(checker.diagnosticsOf(module)).toMatchObject([
    { code: 5916, message: expect.stringContaining('overloaded') },
  ]);
});

it('keeps a source spelling out of the host start table', () => {
  const main = `fn identity(n: Int) -> Int: n
@AliasFor{"identity"} fn other(n: Int) -> Int
live async fn main() -> Int: other(3)`;
  expect(definitionOf(main).starts.map(({ key }) => key)).toEqual([
    '/pkg/main.identity(Int)',
    '/pkg/main.main()',
  ]);
});

it.each([
  ['fn real(n: Int) -> Int: n', '@Meta{fn n: old(n)} ', true],
  ['fn real(n: Int): old(n)', '', false],
])(
  'resolves alias dependencies consistently across query orders for %s',
  (signature, annotation, valid) => {
    const source = `struct Meta { f: fn(Int) -> Int }
${annotation}${signature}
@AliasFor{"real"} fn old(n: Int) -> Int
fn caller() -> Int: old(3)`;
    const answers = ['diagnostics', 'target', 'body'].map((first) => {
      const checker = checkProgram(stdProgramOf({ main: source }));
      const module = idOf('main');
      const [alias] = checker.topLevelFunctions(module, 'old');
      const [caller] = checker.topLevelFunctions(module, 'caller');
      if (!(alias && caller)) {
        throw new Error('Missing function in cyclic fixture');
      }
      if (first === 'target') {
        checker.functionAliasOf(alias);
      }
      if (first === 'body') {
        checker.bodyOf(caller);
      }
      const codes = checker.diagnosticsOf(module).map((d) => d.code);
      return { target: checker.functionAliasOf(alias)?.name.text, codes };
    });
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0]).toEqual(answers[2]);
    const expected = valid
      ? { target: 'real', codes: [5146, 5146] }
      : { target: undefined, codes: expect.arrayContaining([5916]) };
    expect(answers[0]).toEqual(expected);
  },
);
