/**
 * A choice a question past its budget fails is reported as too large to decide, not as a mismatch
 * (proposal 21, Rule 2): a fit, a call's choice and a local's read alike, while one a decidable
 * part fails is the mismatch its typed twin reports. The budget is forced by a type nesting deeper
 * than a question may read (types/algebra/emptiness/measures.ts), fitted into a difference, whose
 * fitting asks whether the value's type is apart from what the difference takes out.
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

  it.each([
    ['by its type', 'fn takes(x: Deep) -> Int: 2\nfn takes(x: String) -> Int: 3\n', 'takes(d)'],
    [
      'by its count',
      'fn takes(x: Deep) -> Int: 2\nfn takes(x: Deep, y: Int) -> Int: 3\n',
      'takes(d, 1)',
    ],
  ])(
    "is decided past the measure where no candidate's question needs it: an overload %s",
    (_case, overloads, call) => {
      const text = `type Deep = ${nested(120)}\n${overloads}fn f(d: Deep) -> Int: ${call}`;
      expect(reported(text).codes).toEqual([]);
    },
  );

  it("is too large to decide: an overload's choice, one candidate past it", () => {
    // Within the budget both candidates take a `Deep` (ambiguous, 5003); past it, ruling the
    // difference's candidate out would choose `takes(x: Deep)` on a wrong "no".
    const both = 'fn takes(x: Deep) -> Int: 2\n';
    const text = (depth: number) => program(depth, 'takes(d)').replace('fn f(', `${both}fn f(`);
    const { ambiguousCall, overloadClash } = checkerDiagnostics;
    expect(reported(text(3)).codes).toEqual([overloadClash.code, ambiguousCall.code]);
    expect(reported(text(120))).toEqual({
      codes: [questionTooLarge.code, questionTooLarge.code],
      spanTexts: ['takes', 'takes(d)'],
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

  it("is too large to decide: a pattern's choice", () => {
    const text = `type Deep = ${nested(120)}\nfn f(d: Deep - (Int, Int)) -> Int:\n  match d:\n    case Deep as e: e.0`;
    expect(reported(text)).toEqual({ codes: [questionTooLarge.code], spanTexts: ['Deep'] });
    expect(reported(text.replace(nested(120), nested(3))).codes).toEqual([]);
  });

  it.each([
    ['a later case', 'match d:\n    case (a, b, c): 1\n    case _: 2'],
    ["a later case's binder", 'match d:\n    case (a, b, c): 1\n    case x: x.0'],
    ['an `is`', 'if d is (a, b, c): 1 else: 2'],
  ])('leaves a member past the budget among what %s is left, reporting nothing', (_, body) => {
    // Whether `Deep` is below `(Int, Int, Int)` is past the budget: it stays among what is left,
    // which only narrows a binder and decides an `is`, so the wider answer is sound as it is.
    const text = `type Deep = ${nested(120)}\nfn f(d: Deep | (Int, Int, Int)) -> Int:\n  ${body}`;
    expect(reported(text).codes).toEqual([]);
  });

  it('takes a difference apart by its left side, which asks nothing (B158)', () => {
    const text = `type Deep = ${nested(120)}\nfn f(d: Deep - (Int, Int)) -> Int:\n  match d:\n    case (a, b): a`;
    expect(reported(text).codes).toEqual([]);
  });

  it('is decided where the types are within the budget', () => {
    expect(reported(program(3, 'const kept: Deep - (Int, Int) = d\n  1')).codes).toEqual([]);
    expect(reported(program(3, 'const kept: Deep - Deep = d\n  1')).codes).toEqual([
      typeMismatch.code,
    ]);
  });
});
