/**
 * Narrowing on names (proposal 19, Rules 1–2): a name tested reads with the type the test leaves it
 * where the test is known to hold or fail, and runs as the `match` taking the same value apart.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { gives } from './narrowing.test-kit.ts';

const operatorTypes = 5016;
const decidedCondition = 5421;

describe('a test runs as the match taking its value apart', () => {
  it.each([
    {
      value: 'an optional',
      tested: 'fn f(x: Int?) -> String:\n  if x is not None: `${x + 1}` else: "none"',
      matched:
        'fn f(x: Int?) -> String:\n  match x:\n    case None: "none"\n    case v: `${v + 1}`',
      body: 'f(5) + f(none)',
      result: '6none',
    },
    {
      value: 'a literal',
      tested: 'fn f(x: Int | String) -> String:\n  if x is 1: "one" else: `${x}`',
      matched:
        'fn f(x: Int | String) -> String:\n  match x:\n    case 1: "one"\n    case v: `${v}`',
      body: 'f(1) + f(2) + f("s")',
      result: 'one2s',
    },
    {
      value: 'a union',
      tested: 'fn f(x: Int | String) -> String:\n  if x is Int: `${x + 1}` else: x',
      matched:
        'fn f(x: Int | String) -> String:\n  match x:\n    case Int as n: `${n + 1}`\n    case s: s',
      body: 'f(1) + f("s")',
      result: '2s',
    },
    {
      value: 'a trait object',
      tested: 'fn f(x: any(Stringable)) -> String:\n  if x is Int: `${x + 1}` else: x.toString()',
      matched:
        'fn f(x: any(Stringable)) -> String:\n  match x:\n    case Int as n: `${n + 1}`\n    case s: s.toString()',
      body: 'f(1) + f("s")',
      result: '2s',
    },
    {
      value: 'a generic instance emptying the meet',
      tested: 'fn f<T>(x: T) -> String:\n  if x is Int: `${x + 1}` else: "other"',
      matched:
        'fn f<T>(x: T) -> String:\n  match x:\n    case Int as n: `${n + 1}`\n    case _: "other"',
      body: 'f(1) + f("s")',
      result: '2other',
    },
  ])('$value', async ({ tested, matched, body, result }) => {
    expect(await gives(body, tested)).toBe(result);
    expect(await gives(body, matched)).toBe(result);
  });
});

describe('where a test holds and where it fails', () => {
  it.each([
    ['!= none', 'if x != none: `${x + 1}` else: "n"', '6'],
    ['none !=', 'if none != x: `${x + 1}` else: "n"', '6'],
    ['the else of == none', 'if x == none: "n" else: `${x + 1}`', '6'],
    ['== a constant of None', 'const empty: None = none\nif x == empty: "n" else: `${x + 1}`', '6'],
    ['not', 'if not (x is None): `${x + 1}` else: "n"', '6'],
    ['the right side of and', 'const big = x != none and x > 3\n`${big}`', 'true'],
    ['the right side of or', 'const small = x == none or x < 3\n`${small}`', 'false'],
    ['a chained comparison', 'if none != x < 9: `${x + 1}` else: "n"', '6'],
  ])('%s', async (_, body, result) => {
    expect(await gives(`const x: Int? = 5\n${body}`)).toBe(result);
  });

  it('and holding, or failing: both names present', async () => {
    const declarations = 'const a: Int? = 1\nconst b: Int? = 2';
    expect(await gives('if a != none and b != none: `${a + b}` else: "n"', declarations)).toBe('3');
    expect(await gives('if a == none or b == none: "n" else: `${a + b}`', declarations)).toBe('3');
  });

  it('each later elif and the else read what the tests before them leave', async () => {
    const f =
      'fn f(x: Int | String | Bool) -> String:\n  if x is Int: `${x + 1}` elif x is String: x else: `${not x}`';
    expect(await gives('f(1) + f("s") + f(true)', f)).toBe('2sfalse');
  });

  it('narrows a chained comparison operand computed once, held for its links', async () => {
    const declarations = 'fn next() -> Int?: 2';
    expect(await gives('if none != next() < 3: "small" else: "n"', declarations)).toBe('small');
  });

  it.each([
    ['as declared first', '`${limit ?? 0}` + (if limit != none: `${limit + 1}` else: "n")', '45'],
    ['narrowed first', '(if limit != none: `${limit + 1}` else: "n") + `${limit ?? 0}`', '54'],
  ])('reads a module constant narrowed where tested, and %s', async (_, body, result) => {
    expect(await gives(body, 'const limit: Int? = 4')).toBe(result);
  });

  it('keeps to the name tested, not a name shadowing it', async () => {
    expect(await gives('const x: Int? = 5\nif x != none:\n  const x = "s"\n  x\nelse: "n"')).toBe(
      's',
    );
  });

  it('reaches a lambda, a block and a deferred call written where it holds', async () => {
    const declarations = 'fn twice(f: fn() -> Int) -> Int: f() + f()\nfn inc(n: Int) -> Int: n + 1';
    const body = [
      'const x: Int? = 5',
      'if x != none:',
      '  const f = fn() -> Int: x + 1',
      '  `${f()} ${[1, 2].map { it + x }.at(1) ?? 0} ${twice inc(x)}`',
      'else: "n"',
    ].join('\n');
    expect(await gives(body, declarations)).toBe('6 7 12');
  });

  it('reaches a lambda postponed in the right side of an and, settled after its condition', async () => {
    const declarations = 'fn holds(f: fn(Int) -> Bool) -> Bool: f(1)';
    const body = 'const x: Int? = 5\nif x != none and holds(fn(n): n < x): `${x + 1}` else: "n"';
    expect(await gives(body, declarations)).toBe('6');
  });

  it('teaches each pass of a field loop its own outcome', async () => {
    const declarations = [
      'struct P { a: Int?, b: Int? }',
      'fn show(p: P) -> String:',
      '  [for k, v in ...p: if v != none: `${k}=${v + 1}` else: `${k}=n`].join(",")',
    ].join('\n');
    expect(await gives('show(P{a: 1, b: none})', declarations)).toBe('a=2,b=n');
  });
});

describe('reports', () => {
  it('nothing where the test reaches the use', () => {
    expect(reported('fn f(x: Int?) -> Int:\n  if x != none: x + 1 else: 0').codes).toEqual([]);
  });

  it('a use where the test fails, as before narrowing', () => {
    expect(reported('fn f(x: Int?) -> Bool: x is not None or x > 1').codes).toEqual([
      operatorTypes,
    ]);
  });

  it("an is not's decided value as its own", () => {
    expect(reported('fn f(x: Int) -> Bool: x is not String').codes).toEqual([decidedCondition]);
    expect(reported('fn f(x: Int) -> Bool: x is not Int').codes).toEqual([decidedCondition]);
  });

  it('a final test narrowing decides, which then rules out the else', () => {
    const f =
      'fn f(x: Int | String) -> String:\n  if x is Int: "a" elif x is String: "b" else: "c"';
    expect(reported(f)).toEqual({ codes: [decidedCondition], spanTexts: ['x is String'] });
  });
});

it('runs a chain whose last test narrowing decides', async () => {
  const f = 'fn f(x: Int | String) -> String:\n  if x is Int: "a" elif x is String: "b" else: "c"';
  expect(await gives('f(1) + f("s")', f)).toBe('ab');
});
