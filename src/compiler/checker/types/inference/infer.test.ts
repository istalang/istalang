/**
 * Inferring type arguments (§8.1): a type found where a value must have it exactly is the
 * parameter's own, which a convertible argument can't widen. That inference doesn't depend on the
 * order of the arguments is a combination set (test/conformance/combinations/equivalences/). A
 * system lent to a scope's has one owner at a time: the copy, until it hands back.
 */

import { describe, expect, it } from 'vitest';
import { diagnosedMain } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { universe } from '../algebra/universe.test-kit.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import type { OpenKey } from '../type/index.ts';
import { Inference } from './infer.ts';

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
      expect(diagnosedMain(main).diagnostics.map((d) => [d.code, d.message])).toEqual([
        [code, message],
      ]);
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
    const { diagnostics } = diagnosedMain(keyed);
    expect(diagnostics.map((diagnostic) => diagnostic.message)).toEqual([message]);
  });
});

describe('a system lent to a scope', () => {
  const { fitting, named } = universe();
  const lent = () => {
    const [parameter] = openKeysIn(named('T')) as [OpenKey];
    const lender = new Inference([parameter], fitting);
    const open = lender.open(named('T'));
    return { lender, open, borrower: lender.lent() };
  };

  it('takes no bound while lent: the copy holds its variables, borrowed, open', () => {
    const { lender, open, borrower } = lent();
    const [variable] = openKeysIn(open) as [OpenKey];
    expect(borrower.reading.settledElsewhere(variable)).toBe(true);
    expect(borrower.reading.isBorrowed(variable)).toBe(true);
    expect(borrower.match(open, named('Int'))).toBe(true);
    expect(() => lender.match(open, named('Int'))).toThrow('lent to a scope');
  });

  it('takes bounds again once the copy hands back what it learned', () => {
    const { lender, open, borrower } = lent();
    borrower.match(open, named('Int'));
    borrower.handBackTo(lender, new Set());
    const [variable] = openKeysIn(open) as [OpenKey];
    expect(lender.reading.boundsOf(variable).lower).toHaveLength(1);
    expect(lender.match(open, named('Int'))).toBe(true);
  });
});
