/**
 * End-to-end verification of every row in the 'What changes in behaviour' table of
 * docs/proposals/7-variant-calls.md: one test per row (rows 1–17), covering variants declared in
 * parentheses, called and named as values as functions are, taken apart by call patterns, and the
 * forms refused in their place, each refusal naming the form meant.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../stdlib/prelude/prelude.test-kit.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { reported } from './checker/check.test-kit.ts';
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

describe('proposal 7 behaviour table: row by row', () => {
  it('row 1: a variant declares its fields in parentheses, a default among them', async () => {
    const decls = 'enum V { R(by: String, reason: String = "") }';
    expect(
      await mainGives('String', 'match V.R("x"):\n  case R(by, reason): by + reason', decls),
    ).toBe('x');
  });

  it('row 2: braces declaring a variant are refused, naming its parenthesized form', () => {
    const text = lines(
      'enum V { R { by: String } }',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(messagesOf(text, parserDiagnostics.bracedVariant.code)).toEqual([
      expect.stringContaining('R(by: String)'),
    ]);
  });

  it("row 3: a variant's field after a defaulted one needs a default, as a parameter does", () => {
    const text = lines(
      'enum V { R(a: Int = 0, b: Int) }',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(reported(text).codes).toEqual([checkerDiagnostics.defaultMissing.code]);
  });

  it('row 4: `Ok(v)` builds `Ok` with `value` = `v`', async () => {
    const decls = 'fn f(v: Int) -> Result<Int>: Ok(v)';
    expect(await mainGives('Int', 'match f(4):\n  case Ok(value): value\n  case _: 0', decls)).toBe(
      4,
    );
  });

  it("row 5: a call leaves a variant's defaulted field to its default", async () => {
    const body =
      'match Verdict.Rejected(by: "x"):\n  case Rejected(_, reason): reason\n  case _: ""';
    expect(await mainGives('String', body, verdict)).toBe('no reason given');
  });

  it("row 6: a call's arguments past the fixed fields go into the rest field", async () => {
    const decls = lines('enum Node:', '  Leaf', '  Group(title: String, ...children: Array<Node>)');
    const body =
      'match Node.Group("t", Node.Leaf, Node.Leaf):\n  case Group(_, ...children): children.length()\n  case _: 0';
    expect(await mainGives('Int', body, decls)).toBe(2);
  });

  it('row 7: a variant named as a value is a function, `vs.map(Result.Ok)`', async () => {
    const body = 'const rs: Array<Result<Int>> = [1, 2].map(Result.Ok)\nrs == [Ok(1), Ok(2)]';
    expect(await mainGives('Bool', body)).toBe(true);
  });

  it("row 8: a bare variant is a function value where the expected function's result is its enum", async () => {
    const body = 'const f: fn(Int) -> Result<Int> = Ok\nf(5) == Ok(5)';
    expect(await mainGives('Bool', body)).toBe(true);
  });

  it('row 9: a bare variant two enums the module names have is refused, naming both qualified', () => {
    const text = lines(
      'enum Health { Ok, Degraded }',
      'fn f(xs: Array<Int>) -> Int:',
      '  _ = xs.map(Ok)',
      '  0',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(messagesOf(text, checkerDiagnostics.bareVariant.code)).toEqual([
      expect.stringMatching(bothQualified),
    ]);
  });

  it('row 10: `case Ok(v)` binds `v` to the value', async () => {
    const body = 'const r: Result<Int> = Ok(7)\nmatch r:\n  case Ok(v): v\n  case Err(_): 0';
    expect(await mainGives('Int', body)).toBe(7);
  });

  it('row 11: `as` binds the enum, through which the variant its pattern proved reads its field', () => {
    const text = lines(
      verdict,
      'fn f(v: Verdict) -> String:',
      '  match v:',
      '    case Rejected(...) as r: r.by',
      '    case _: ""',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(reported(text).spanTexts).toEqual([]);
  });

  it('row 12: a bare variant with fields matches any of its values, warned of with its call', async () => {
    const body =
      'match Verdict.Rejected("x"):\n  case Rejected as r: r == Rejected("x")\n  case _: false';
    expect(await mainGives('Bool', body, verdict)).toBe(true);
    const text = lines(
      verdict,
      'fn f(v: Verdict) -> Int:',
      '  match v:',
      '    case Rejected as r: 1',
      '    case _: 0',
      'fn g(r: Result<Unit>) -> Int:',
      '  match r:',
      '    case Ok: 1',
      '    case Err(_): 0',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(messagesOf(text, checkerDiagnostics.bareVariantPattern.code)).toEqual([
      expect.stringContaining("'Rejected(...)'"),
    ]);
  });

  it('row 13: `case Expired()` matches `Expired`, warned of with its name', async () => {
    const decls = 'enum Decision { Approved, Expired }';
    const body = 'match Decision.Expired:\n  case Expired(): 1\n  case _: 0';
    expect(await mainGives('Int', body, decls)).toBe(1);
    const text = lines(
      decls,
      'fn f(d: Decision) -> Int:',
      '  match d:',
      '    case Expired(): 1',
      '    case _: 0',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(messagesOf(text, checkerDiagnostics.fieldlessCalled.code)).toEqual([
      expect.stringContaining("'Expired'"),
    ]);
  });

  it('row 14: `case List()` matches any `List`, warned of naming `List(...)`', async () => {
    const decls = 'enum Bag { List(...items: Array<Int>), Empty }';
    const body = 'match Bag.List(1, 2):\n  case List(): 1\n  case _: 0';
    expect(await mainGives('Int', body, decls)).toBe(1);
    const text = lines(
      decls,
      'fn f(b: Bag) -> Int:',
      '  match b:',
      '    case List(): 1',
      '    case _: 0',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(messagesOf(text, checkerDiagnostics.defaultsCallPattern.code)).toEqual([
      expect.stringContaining("'List(...)'"),
    ]);
  });

  it('row 15: a variant built in braces or a block is refused, naming its call', () => {
    const text = lines(
      verdict,
      'fn f(v: Int) -> Result<Int>: Ok{v}',
      'fn g() -> Result<Int>: Ok{42}',
      'fn h() -> Verdict: Verdict.Rejected{by: "legal"}',
      'fn k() -> Verdict:',
      '  const v: Verdict = Rejected:',
      '    by: "legal"',
      '  v',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(messagesOf(text, checkerDiagnostics.variantInBraces.code)).toEqual([
      expect.stringContaining("'Ok(…)'"),
      expect.stringContaining("'Ok(…)'"),
      expect.stringContaining("'Rejected(…)'"),
      expect.stringContaining("'Rejected(…)'"),
    ]);
  });

  it('row 16: a variant taken apart in braces is refused, naming its call pattern', () => {
    const text = lines(
      verdict,
      'fn f(v: Verdict) -> String:',
      '  match v:',
      '    case Rejected{by}: by',
      '    case Approved: ""',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(messagesOf(text, checkerDiagnostics.variantInBracesPattern.code)).toEqual([
      expect.stringContaining("'Rejected(…)'"),
    ]);
    expect(reported(text).codes).toEqual([checkerDiagnostics.variantInBracesPattern.code]);
  });

  it('row 17: `Expired()` is `Expired`, warned of with its name', async () => {
    const decls = 'enum Decision { Approved, Expired }';
    expect(await mainGives('Bool', 'Decision.Expired() == Decision.Expired', decls)).toBe(true);
    const text = lines(
      decls,
      'fn f() -> Decision: Decision.Expired()',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
    );
    expect(messagesOf(text, checkerDiagnostics.fieldlessCalled.code)).toEqual([
      expect.stringContaining("'Expired'"),
    ]);
  });
});
