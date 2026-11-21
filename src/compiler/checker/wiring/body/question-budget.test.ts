/**
 * A choice a question past its budget fails is reported as too large to decide, not as a mismatch
 * (proposal 21, Rule 2): a fit, a call's choice and a local's read alike, while one a decidable
 * part fails is the mismatch its typed twin reports. The budget is forced by a type nesting deeper
 * than a question may read (types/algebra/measures.ts), fitted into a difference, whose fitting asks
 * whether the value's type is apart from what the difference takes out.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const { questionTooLarge, typeMismatch } = checkerDiagnostics;

/** `(Int, (Int, … Int))`, nesting `depth` pairs. */
const nested = (depth: number): string => (depth === 0 ? 'Int' : `(Int, ${nested(depth - 1)})`);

const program = (depth: number, body: string) =>
  `type Deep = ${nested(depth)}\nfn takes(x: Deep - (Int, Int)) -> Int: 1\nfn f(d: Deep) -> Int:\n  ${body}`;

describe('a choice a question past its budget fails', () => {
  it.each([
    ['a fit', 'const kept: Deep - (Int, Int) = d\n  1', 'd'],
    ["a call's choice", 'takes(d)', 'takes(d)'],
  ])('is too large to decide: %s', (_case, body, at) => {
    expect(reported(program(120, body))).toEqual({
      codes: [questionTooLarge.code],
      spanTexts: [at],
    });
  });

  it("is too large to decide: a local's element read where a difference is taken", () => {
    const reads = 'type Kept = Deep - (Int, Int)\nfn reads(f: fn() -> Kept) -> Int: 1\n';
    const body = 'let xs = []\n  xs.push(d)\n  reads(fn(): xs[0])';
    const text = program(120, body).replace('fn takes', `${reads}fn takes`);
    expect(reported(text)).toEqual({ codes: [questionTooLarge.code], spanTexts: ['xs[0]'] });
  });

  it.each([
    ["a call's other argument", 'fn h(x: Kept, y: String) -> Int: 1\n', 'h(d, 5)', '5'],
    ["a tuple's other item", '', 'const pair: (Kept, String) = (d, 5)\n  1', '(d, 5)'],
  ])('is a mismatch where a decidable part fails it, as typed: %s', (_case, declared, body, at) => {
    const text = program(120, body).replace(
      'fn takes',
      `type Kept = Deep - (Int, Int)\n${declared}fn takes`,
    );
    expect(reported(text)).toEqual({ codes: [typeMismatch.code], spanTexts: [at] });
  });

  it('is decided where the types are within the budget', () => {
    expect(reported(program(3, 'const kept: Deep - (Int, Int) = d\n  1')).codes).toEqual([]);
    expect(reported(program(3, 'const kept: Deep - Deep = d\n  1')).codes).toEqual([
      typeMismatch.code,
    ]);
  });
});
