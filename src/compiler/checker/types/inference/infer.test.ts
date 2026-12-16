/**
 * Inferring type arguments (§8.1): a type found where a value must have it exactly is the
 * parameter's own, which a convertible argument can't widen. That inference doesn't depend on the
 * order of the arguments is a combination set (test/conformance/combinations/equivalences/).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

describe('a type found where a value must have it exactly', () => {
  it.each([
    [
      '1',
      checkerDiagnostics.typeMismatch.code,
      'Expected fn(Int) -> (Int, Bool), found sendable fn(Int) -> (Int, String).',
    ],
    [
      '"bad"',
      checkerDiagnostics.cannotInfer.code,
      "Can't infer 'T' for 'ap'; give the type arguments explicitly.",
    ],
  ])(
    'keeps the rejected reference’s evidence when explaining the following argument %s',
    (value, code, message) => {
      const main = [
        'fn ap<T>(f: &fn(Int) -> (T, Bool), x: T) -> Int: 0',
        'fn f() -> Int:',
        '  let g = fn(a: Int) -> (Int, String): (1, "a")',
        `  return ap(&g, ${value})`,
      ].join('\n');
      expect(
        diagnosedAt(stdProgramOf({ main }), 'main').diagnostics.map((d) => [d.code, d.message]),
      ).toEqual([[code, message]]);
    },
  );
});

describe('member parameters (§8.1)', () => {
  it.each([
    [
      "names the keys a struct's settle to, and the literal as written",
      'fn use(t: Table<Balance>) -> Int: t.eq("persn", "u1")',
      `'K' stands for one member of keyof(Balance), "days" | "person", which "persn" isn't (§8.1).`,
    ],
    [
      'says when the keys are not known yet',
      'fn use<R: { [_]: Encodable }>(t: Table<R>) -> Int: t.eq("person", 1)',
      `'K' stands for one member of keyof(R), keys this call doesn't know yet, which "person" isn't (§8.1).`,
    ],
  ])('an argument outside the union %s', (_case, use, message) => {
    const keyed = [
      "import Encodable from '/std/json'",
      'struct Table<R> { _key: String }',
      'struct Balance { person: String, days: Int }',
      'fn eq<R: { [_]: Encodable }, K in keyof(R)>(self: Table<R>, field: K, value: R[K]) -> Int: 0',
      use,
    ].join('\n');
    const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': keyed }), 'main.ista');
    expect(diagnostics.map((diagnostic) => diagnostic.message)).toEqual([message]);
  });
});
