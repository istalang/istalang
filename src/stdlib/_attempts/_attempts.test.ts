/**
 * `try`/`catch` as the checker sees it (spec §12): the handler's `e` and the whole
 * expression's type per row, and the one error each work no row takes gives, worded by the
 * module's hints. What each row gives at run time is `_attempts.test.ista`'s.
 */

import { describe, expect, it } from 'vitest';
import { worded } from '../../compiler/checker/rules/annotations/hints/hints.test-kit.ts';

const declarations = [
  'fn parsed(text: String) -> Result<Int, String>: Err(text)',
  'fn found(text: String) -> Int?: none',
  'fn both(text: String) -> Result<Int, String>?: none',
  'live async fn parsedLater(text: String) -> Result<Int, String>: Err(text)',
  'live async fn foundLater(text: String) -> Int?: none',
  'live async fn bothLater(text: String) -> Result<Int, String>?: none',
  'ista fn istaCount() -> Int: 1',
  'live async fn lengthLater(text: String) -> Int: text.length()',
];

/** What `main.ista` reports with `lines` in a `live async fn main()`: code, span text, message. */
function reportedIn(...lines: readonly string[]) {
  const source = [...declarations, 'live async fn main():', ...lines.map((line) => `  ${line}`)];
  return worded(source.join('\n')).map(({ code, at, message }) => ({ code, at, message }));
}

const rowOfHint = (work: string) =>
  `try needs work that can fail: a Result, an optional, or a future of one; this work gives ${work}`;

describe('try/catch', () => {
  it.each([
    ['a Result', 'try { parsed("") }', 'String'],
    ['an optional', 'try { found("") }', 'None'],
    ['a future of a Result', 'await try { await parsedLater("") }', 'String | Cancelled'],
    ['a Result a bare Ok ends', 'try { Ok(parsed("")? + 1) }', 'String'],
    [
      'a future of a Result a bare Ok ends',
      'await try { Ok((await parsedLater(""))? + 1) }',
      'String | Cancelled',
    ],
    ['a future of an optional', 'await try { await foundLater("") }', 'Cancelled?'],
    ['a future of anything else', 'await try { await lengthLater("") }', 'Cancelled'],
  ])(
    "gives %s's value or the handler's, the handler meeting its failure",
    (_row, work, failure) => {
      const handled = `${work} catch fn(e): true`;
      const met = `${work} catch fn(e): {\n    const failed: Never = e\n    0\n  }`;
      expect(reportedIn(`const x: Never = ${handled}`, `const y = ${met}`, '_ = y')).toEqual([
        { code: 5001, at: handled, message: 'Expected Never, found Int | Bool.' },
        { code: 5001, at: 'e', message: `Expected Never, found ${failure}.` },
      ]);
    },
  );

  it.each([
    ['an optional Result', 'try { both("") }', 'Result<Int, String>?'],
    [
      'a future of an optional Result',
      'try { await bothLater("") }',
      'Future<Result<Int, String>?, "live">',
    ],
    ['infallible work', 'try { 5 }', 'Int'],
  ])('refuses %s with one error, worded by RowOf, and none for the handler', (_row, work, type) => {
    const call = `${work} catch fn(e): e.nothing()`;
    expect(reportedIn(`const x = ${call}`, '_ = x')).toEqual([
      { code: 5002, at: call, message: rowOfHint(type) },
    ]);
  });

  it('refuses work whose outer shape a type parameter decides with one unworded error', () => {
    const source = ['fn guarded<T>(x: T?) -> T | Int:', '  try { x } catch fn(e): 0'].join('\n');
    expect(worded(source).map(({ code, at, message }) => ({ code, at, message }))).toEqual([
      {
        code: 5002,
        at: 'try { x } catch fn(e): 0',
        message: 'No \'op_call\' takes (Tried<T?, "simple", RowOf<T?>>, _).',
      },
    ]);
  });

  it('takes a Result work whose type parameters a generic body leaves open', () => {
    const source = [
      'fn guarded<T>(x: Result<T, String>) -> T | Int:',
      '  try { x } catch fn(e): e.length()',
    ].join('\n');
    expect(worded(source)).toEqual([]);
  });

  it('reports a try left without a handler as unused, worded by Tried', () => {
    expect(reportedIn('try { parsed("") }', '_ = 1')).toEqual([
      {
        code: 5025,
        at: 'try { parsed("") }',
        message: "'try { … }' runs nothing without a handler: add 'catch fn(e): …'",
      },
    ]);
  });

  it("gives a simple work's handler its mark: it can't call ista code", () => {
    const codes = reportedIn('const x = try { parsed("") } catch fn(e): istaCount()', '_ = x').map(
      ({ code }) => code,
    );
    expect(codes).toEqual([5606]);
  });

  it('refuses a handler that awaits', () => {
    const codes = reportedIn(
      'const x = await try { await lengthLater("") } catch fn(e): {',
      '  _ = await lengthLater("")',
      '  0',
      '}',
      '_ = x',
    ).map(({ code }) => code);
    expect(codes).toEqual([5022]);
  });
});
