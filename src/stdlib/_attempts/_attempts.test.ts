/**
 * How the module's hints word the errors `try`/`catch` gives (spec §12): a work no row takes is
 * worded by `RowOf`'s hint, unless a type parameter decides its outer form; a `try` left without a
 * handler by `Tried`'s. Which codes each case reports, and each row's types, are conformance tests
 * (test/conformance/12-errors-and-panics/00-errors-and-panics/try-catch.ista); what each row gives
 * at run time is `_attempts.test.ista`'s.
 */

import { describe, expect, it } from 'vitest';
import { worded } from '../../compiler/checker/rules/annotations/hints/hints.test-kit.ts';

const declarations = [
  'fn parsed(text: String) -> Result<Int, String>: Err(text)',
  'fn both(text: String) -> Result<Int, String>?: none',
  'live async fn bothLater(text: String) -> Result<Int, String>?: none',
];

/** What `main.ista` reports with `lines` in a `live async fn main()`: code, span text, message. */
function reportedIn(...lines: readonly string[]) {
  const source = [...declarations, 'live async fn main():', ...lines.map((line) => `  ${line}`)];
  return worded(source.join('\n')).map(({ code, at, message }) => ({ code, at, message }));
}

describe('try/catch', () => {
  it.each([
    ['an optional Result', 'try { both("") }', 'Result<Int, String>?'],
    [
      'a future of an optional Result',
      'try { await bothLater("") }',
      'Future<Result<Int, String>?, Live>',
    ],
    ['infallible work', 'try { 5 }', 'Int'],
  ])('words the refusal of %s by RowOf', (_row, work, type) => {
    const call = `${work} catch fn(e): e.nothing()`;
    expect(reportedIn(`const x = ${call}`, '_ = x')).toEqual([
      {
        code: 5002,
        at: call,
        message: `try needs work that can fail: a Result, an optional, or a future of one; this work gives ${type}`,
      },
    ]);
  });

  it('leaves unworded the refusal of work whose outer shape a type parameter decides', () => {
    const source = ['fn guarded<T>(x: T?) -> T | Int:', '  try { x } catch fn(e): 0'].join('\n');
    expect(worded(source).map(({ message }) => message)).toEqual([
      "No 'op_call' takes (Tried<T?, Never, RowOf<T?>>, _).",
    ]);
  });

  it('words a try left without a handler by Tried', () => {
    expect(reportedIn('try { parsed("") }', '_ = 1').map(({ message }) => message)).toEqual([
      "'try { … }' runs nothing without a handler: add 'catch fn(e): …'",
    ]);
  });
});
