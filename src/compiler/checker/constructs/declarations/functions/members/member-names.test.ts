/**
 * One meaning per name where a getter or a method is declared (member-names.ts, §5.2): on a
 * concrete receiver, a clash every use would meet is reported at the declaration; a generic
 * receiver's is left to each use.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';

const { fieldOrGetter, fieldOrMethod } = checkerDiagnostics;

describe('a member declared for a concrete receiver', () => {
  it('is reported beside a field, getter or method of its name, with no use', () => {
    const source = [
      'struct S { n: Int, m: Int }',
      'fn get n(self: S) -> Int: 1',
      'fn m(self: S, x: Int) -> Int: x',
      'fn get k(self: S) -> Int: 2',
      'fn k(self: S, x: Int) -> Int: x',
    ];
    expect(reported(source.join('\n'))).toEqual({
      codes: [fieldOrGetter.code, fieldOrMethod.code, fieldOrMethod.code],
      spanTexts: ['n', 'm', 'k'],
    });
  });

  it("leaves a generic receiver's clash to each use, and other types' members alone", () => {
    const source = [
      'struct P { tag: Int }',
      'struct Q { other: Int }',
      'fn get tag<T>(self: T) -> Int: 1',
      'fn tag(self: Q) -> Int: 2',
    ];
    expect(reported(source.join('\n'))).toEqual({ codes: [], spanTexts: [] });
    expect(reported([...source, 'fn f(p: P) -> Int: p.tag'].join('\n')).codes).toEqual([
      fieldOrGetter.code,
    ]);
  });
});
