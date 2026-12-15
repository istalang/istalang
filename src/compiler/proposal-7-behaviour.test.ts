/**
 * Each refusal of a variant's form names the form meant (docs/proposals/7-variant-calls.md, §5.3):
 * the parenthesized declaration, both qualified spellings of an ambiguous bare variant, the call
 * pattern and the call. What is refused and what runs is a conformance test
 * (test/conformance/05-declarations/03-enums/variant-calls.test.ista, invalid-variant-calls.ista).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';
import { diagnosedAt } from './compile.test-kit.ts';
import { parserDiagnostics } from './parser/diagnostics.ts';
import { lines } from './parser/parse.test-kit.ts';

/** A message naming both `Health.Ok` and `Result.Ok`, in either order. */
const bothQualified = /Health\.Ok.*Result\.Ok|Result\.Ok.*Health\.Ok/u;

const verdict = lines(
  'enum Verdict:',
  '  Approved',
  '  Rejected(by: String, reason: String = "no reason given")',
);

/** The messages checking `text` as `main.ista` reports with `code`. */
function messagesOf(text: string, code: number): readonly string[] {
  const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': text }), 'main.ista');
  return diagnostics.filter((each) => each.code === code).map(({ message }) => message);
}

describe('a refused variant form', () => {
  it.each([
    [
      'braces declaring a variant name its parenthesized form',
      'enum V { R { by: String } }',
      parserDiagnostics.bracedVariant.code,
      ['R(by: String)'],
    ],
    [
      'a bare variant pattern of a variant with fields names its call pattern',
      lines(
        verdict,
        'fn f(v: Verdict) -> Int:',
        '  match v:',
        '    case Rejected as r: 1',
        '    case _: 0',
      ),
      checkerDiagnostics.bareVariantPattern.code,
      ["'Rejected(...)'"],
    ],
    [
      '`case Expired()` names the variant without fields',
      lines(
        'enum Decision { Approved, Expired }',
        'fn f(d: Decision) -> Int:',
        '  match d:',
        '    case Expired(): 1',
        '    case _: 0',
      ),
      checkerDiagnostics.fieldlessCalled.code,
      ["'Expired'"],
    ],
    [
      '`case List()` names the pattern taking every field',
      lines(
        'enum Bag { List(...items: Array<Int>), Empty }',
        'fn f(b: Bag) -> Int:',
        '  match b:',
        '    case List(): 1',
        '    case _: 0',
      ),
      checkerDiagnostics.defaultsCallPattern.code,
      ["'List(...)'"],
    ],
    [
      'a variant built in braces or a block names its call',
      lines(
        verdict,
        'fn f(v: Int) -> Result<Int>: Ok{v}',
        'fn h() -> Verdict: Verdict.Rejected{by: "legal"}',
      ),
      checkerDiagnostics.variantInBraces.code,
      ["'Ok(…)'", "'Rejected(…)'"],
    ],
    [
      'a variant taken apart in braces names its call pattern',
      lines(
        verdict,
        'fn f(v: Verdict) -> String:',
        '  match v:',
        '    case Rejected{by}: by',
        '    case Approved: ""',
      ),
      checkerDiagnostics.variantInBracesPattern.code,
      ["'Rejected(…)'"],
    ],
    [
      '`Expired()` names the variant without fields',
      lines('enum Decision { Approved, Expired }', 'fn f() -> Decision: Decision.Expired()'),
      checkerDiagnostics.fieldlessCalled.code,
      ["'Expired'"],
    ],
  ])('%s', (_case, text, code, named) => {
    expect(messagesOf(text, code)).toEqual(named.map((form) => expect.stringContaining(form)));
  });

  it('names both qualified spellings of a bare variant two enums have', () => {
    const text = lines(
      'enum Health { Ok, Degraded }',
      'fn f(xs: Array<Int>) -> Int:',
      '  _ = xs.map(Ok)',
      '  0',
    );
    expect(messagesOf(text, checkerDiagnostics.bareVariant.code)).toEqual([
      expect.stringMatching(bothQualified),
    ]);
  });
});
