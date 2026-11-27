/**
 * Narrowing on names as a program meets it (proposal 19, Rules 1–2), beyond narrowing.test.ts: a
 * test's operand runs once however its outcomes are composed, a generic's every instantiation reads
 * its narrowed names right, a constant imported from another module narrows as a local one does,
 * a postponed lambda keeps what its condition taught, and `is not` refuses what it can't bind.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { decidedCondition, gives, givesImporting } from './narrowing.test-kit.ts';

describe('a tested operand runs once', () => {
  // `next` counts its calls in `count`, a `let` the body reads after the condition.
  const counted = (value: string) =>
    `let count = 0\nfn next() -> Int?:\n  count += 1\n  ${value}\n`;

  it.each([
    ['a chained comparison', 'none != next() < 3', 'y', 'n'],
    ['an and', 'next() != none and 1 < 3', 'y', 'n'],
    ['an or', 'next() == none or 1 < 3', 'y', 'y'],
    ['a not', 'not (next() == none)', 'y', 'n'],
    ['an is not', 'next() is not None', 'y', 'n'],
    ['a parenthesized is not', '(next() is not None)', 'y', 'n'],
  ])('%s', async (_, condition, whenSome, whenNone) => {
    const run = (value: string) =>
      gives(`${counted(value)}const r = if ${condition}: "y" else: "n"\n\`\${r}\${count}\``);
    expect(await run('2')).toBe(`${whenSome}1`);
    expect(await run('none')).toBe(`${whenNone}1`);
  });
});

describe('a generic reads a narrowed name as each of its instantiations', () => {
  it.each([
    {
      test: 'x is Int',
      declarations: 'fn g<T>(x: T, d: T) -> T:\n  if x is Int: x else: d',
      body: '`${g<Int | String>(1, "z")}${g<Int | String>("a", "z")}${g<String>("a", "z")}${g<Int>(5, 6)}`',
      result: '1zz5',
    },
    {
      test: 'x is Int, over a value that is Int?',
      declarations: 'fn g<T>(x: T, d: T) -> T:\n  if x is Int: x else: d',
      body: '`${g<Int?>(5, none)}${g<Int?>(none, 7)}`',
      result: '57',
    },
    {
      test: 'x is Int, over a trait object',
      declarations: 'fn g<T>(x: T) -> Int:\n  if x is Int: x else: 0',
      body: '`${g<any(Stringable)>(4)}${g<any(Stringable)>("s")}`',
      result: '40',
    },
    {
      test: 'x is not Int, whose else makes the meet Never',
      declarations: 'fn g<T>(x: T) -> String:\n  if x is not Int: "other" else: `${x + 1}`',
      body: 'g<Int>(4) + g<String>("s") + g<Int | String>(1) + g<Int | String>("s")',
      result: '5other2other',
    },
    {
      test: 'x != none, whose fact is read back as a T',
      declarations: 'fn g<T>(x: T, d: T) -> T:\n  if x != none: x else: d',
      body: '`${g<Int?>(none, 3)}${g<Int?>(2, 3)}${g<Int>(2, 3)}`',
      result: '322',
    },
    {
      test: 'x is not None on a T?',
      declarations: 'fn g<T>(x: T?, d: T) -> T:\n  if x is not None: x else: d',
      body: '`${g<Int>(none, 3)}${g<Int>(4, 3)}${g<Int | String>("a", 1)}`',
      result: '34a',
    },
  ])('$test', async ({ declarations, body, result }) => {
    expect(await gives(body, declarations)).toBe(result);
  });
});

describe('not, and and or compose what their parts teach', () => {
  // `f(x, y)` over (1, 2), (none, 2), (1, none), (9, none) and (9, 4).
  const inputs = '`${f(1, 2)}|${f(none, 2)}|${f(1, none)}|${f(9, none)}|${f(9, 4)}`';

  it.each([
    [
      'not of an and, where it fails',
      'if not (x != none and y != none): 0 else: x + y',
      '3|0|0|0|13',
    ],
    [
      'not of an or, where it holds',
      'if not (x == none or y == none): x + y else: 0',
      '3|0|0|0|13',
    ],
    ['not of a not', 'if not not (x != none and y != none): x + y else: 0', '3|0|0|0|13'],
    [
      'an or in the right of an and',
      'if x != none and (y != none or x > 5): x + (y ?? 0) else: 0',
      '3|0|0|9|13',
    ],
    [
      'elif after an and',
      'if x != none and y != none: x + y elif x != none: x else: 0',
      '3|0|1|9|13',
    ],
    ['elif after an or', 'if x == none or y == none: 0 elif x > y: x else: y', '2|0|0|0|9'],
    [
      'is not in the left of an and',
      'if x is not None and y is not None: x + y else: 0',
      '3|0|0|0|13',
    ],
    ['is not in the left of an or', 'if x is None or y is None: 0 else: x + y', '3|0|0|0|13'],
  ])('%s', async (_, test, result) => {
    const f = `fn f(x: Int?, y: Int?) -> Int:\n  ${test}`;
    expect(reported(f).codes).toEqual([]);
    expect(await gives(inputs, f)).toBe(result);
  });
});

describe('a lambda sees what holds where it is written', () => {
  const apply =
    'fn apply<T, R>(v: T, f: fn(T) -> R) -> R: f(v)\nfn yes<T>(v: T, f: fn(T) -> Bool) -> Bool: f(v)';

  it('a postponed lambda in a condition keeps the narrowing of the condition', async () => {
    const declarations = `${apply}\nfn f(x: Int?) -> Int:\n  if x != none and yes(3, fn(n) -> Bool: not (n > x)): x + 1 else: 0`;
    expect(await gives('`${f(5)}${f(1)}${f(none)}`', declarations)).toBe('600');
  });

  it('a local fn, a returned closure and a block lambda read the narrowed name', async () => {
    const declarations = [
      apply,
      'fn mk(x: Int?) -> fn() -> Int:',
      '  if x != none: fn() -> Int: x + 1 else: fn() -> Int: 0',
      'fn local(x: Int | String) -> String:',
      '  if x is Int:',
      '    fn inner() -> Int: x + 1',
      '    `${inner()}`',
      '  else: x',
      'fn block(x: Int?) -> Int:',
      '  if x == none: 0 else: apply(3) { it + x }',
    ].join('\n');
    expect(
      await gives(
        '`${mk(4)()}${mk(none)()}${local(1)}${local("s")}${block(5)}${block(none)}`',
        declarations,
      ),
    ).toBe('502s80');
  });

  it('reads a name as declared in the lambda where it is tested there, and narrowed in the one beside it', async () => {
    const declarations =
      'fn f(x: Int?) -> String:\n  if x != none:\n    const g = fn() -> Int: x + 1\n    const h = fn() -> Int: x ?? 100\n    `${g()}${h()}`\n  else: "n"';
    expect(await gives('f(5) + f(none)', declarations)).toBe('65n');
  });
});

describe('a constant of another module narrows as a constant of this one', () => {
  const lib = 'const limit: Int? = 4\nconst k: Int | String = "s"\nfn peek() -> Int: limit ?? 0\n';

  /** What `main` gives, written as the lines under its head, with `./lib` beside it. */
  const importing = (imports: string, ...body: readonly string[]): Promise<unknown> =>
    givesImporting(`import ${imports} from './lib'`, { './lib': lib }, body);

  it("through its module's namespace", async () => {
    expect(
      await givesImporting("import * as lib from './lib'", { './lib': lib }, [
        'const a = if lib.limit != none: `${lib.limit + 1}` else: "n"',
        'a + `${lib.limit ?? 0}`',
      ]),
    ).toBe('54');
  });

  it('narrowed and as declared, in either order, beside the module that holds it', async () => {
    expect(
      await importing(
        '(limit, k, peek)',
        'const a = if limit != none: `${limit + 1}` else: "n"',
        'const b = if k is String: k else: "i"',
        'a + b + `${limit ?? 0}${peek()}${k}`',
      ),
    ).toBe('5s44s');
    expect(
      await importing(
        '(limit, k, peek)',
        'const c = `${limit ?? 0}${k}`',
        'const a = if limit != none: `${limit + 1}` else: "n"',
        'c + a + `${peek()}`',
      ),
    ).toBe('4s54');
  });

  it('under another name', async () => {
    expect(
      await importing(
        '(limit as lim, k as kk)',
        'const c = `${lim ?? 0}`',
        'const a = if lim != none: `${lim + 1}` else: "n"',
        'const b = if kk is String: kk else: "i"',
        'a + c + b + `${kk}`',
      ),
    ).toBe('54ss');
  });
});

describe('a module constant read in a lambda or a local fn', () => {
  it('reads narrowed where tested, as declared where not, whichever is read first', async () => {
    const declarations = [
      'const k: Int | String = 1',
      'const limit: Int? = 4',
      'fn f() -> String:',
      '  const plain = fn() -> String: `${k}`',
      '  const tested = fn() -> String: if k is Int: `${k + 1}` else: "s"',
      '  fn inner() -> Int: if limit != none: limit + 1 else: 0',
      '  plain() + tested() + `${inner()}${limit ?? 0}`',
    ].join('\n');
    expect(await gives('f()', declarations)).toBe('1254');
  });
});

describe('opposite outcomes of one test in different passes of a field loop', () => {
  const declarations = [
    'struct P { a: Int, b: None, c: Int? }',
    'fn show(p: P) -> String:',
    '  [for k, v in ...p: if v != none: `${k}=${v + 1}` else: `${k}=n`].join(",")',
    'fn showIs(p: P) -> String:',
    '  [for k, v in ...p: if v is None: `${k}=n` elif v is Int: `${k}=${v + 1}` else: "?"].join(",")',
  ].join('\n');

  it('each pass runs the branch its own field reaches', async () => {
    const body = '`${show(P{a: 1, b: none, c: 3})} ${show(P{a: 1, b: none, c: none})}`';
    expect(await gives(body, declarations)).toBe('a=2,b=n,c=4 a=2,b=n,c=n');
    const isBody = '`${showIs(P{a: 1, b: none, c: 3})} ${showIs(P{a: 1, b: none, c: none})}`';
    expect(await gives(isBody, declarations)).toBe('a=2,b=n,c=4 a=2,b=n,c=n');
  });

  it('warns of none of them, which the passes decide differently', () => {
    expect(reported(`${declarations}\n`).codes).toEqual([]);
  });
});

describe('is not binds nothing', () => {
  const bindsNothing = 4026;
  const bindsOverConstant = 4025;

  it('refuses each name its pattern binds, once, and shows no use of it', () => {
    expect(reported('fn f(x: Int | String) -> Bool: x is not Int as n').codes).toEqual([
      bindsNothing,
    ]);
    const used = reported('fn f(x: Int | String) -> Int:\n  if x is not n: n else: 0');
    expect(used.codes.filter((code) => code === bindsNothing)).toHaveLength(1);
    expect(used.codes).toContain(4000);
  });

  it('leaves the error of a constant to the one that names the fix, and a name that is none to nothing', () => {
    expect(reported('const limit = 5\nfn f(x: Int) -> Bool: x is not limit').codes).toEqual([
      bindsOverConstant,
    ]);
    expect(reported('fn f(x: Int | String) -> Bool: x is not _').codes).toEqual([]);
    expect(reported('fn f(x: Int?) -> Bool: x is not None and x is not 0').codes).toEqual([]);
  });

  it('warns of a decided test as the value written', () => {
    expect(reported('fn f(x: Int) -> Bool: x is not Int').codes).toEqual([decidedCondition]);
    expect(
      reported('fn f(x: Int?) -> Int:\n  if x != none: (if x == none: 1 else: 2) else: 3').codes,
    ).toEqual([decidedCondition]);
  });
});

describe('a literal a failed test leaves out of a type', () => {
  it('passes where the narrower type is asked for', async () => {
    const declarations = [
      'fn two(x: 2 | 3) -> Int: x',
      'fn rest(x: "a" | "b") -> String: x',
      'fn wide(x: Int | String) -> String: `${x}`',
      'fn f(x: 1 | 2 | 3) -> Int:',
      '  if x is 1: 0 else: two(x)',
      'fn g(x: "a" | "b" | "c") -> String:',
      '  if x is not "c": rest(x) else: "z"',
      'fn h(x: Int | String) -> String:',
      '  if x is 1: "one" else: wide(x)',
    ].join('\n');
    expect(
      await gives('`${f(1)}${f(2)}${f(3)}${g("a")}${g("c")}${h(1)}${h(2)}${h("s")}`', declarations),
    ).toBe('023azone2s');
  });
});
