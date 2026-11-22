/**
 * Proposal 21's written operators (phase 3b, Rule 6): a difference written in a type checks and
 * runs end to end, laid out as its left side. A value its right side holds is refused wherever a
 * difference is expected, and an extern spells a difference in its key, which stores keep. Meets
 * are in meets.test.ts.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf, definitionOf } from '../written-types.test-kit.ts';

describe('a difference (Rule 6)', () => {
  const retryable = 'fn retryable(code: Int - 0) -> Bool: code >= 500';

  it('takes what its left side holds but its right side', async () => {
    expect(await mainGives('Bool', 'retryable(503)', retryable)).toBe(true);
    expect(codesOf(retryable, 'fn f(n: Int) -> Bool: retryable(n)')).not.toEqual([]);
  });

  // The element a one-element tuple converts to is what its right side is tested against.
  it('refuses a value a conversion makes one its right side holds', () => {
    expect(codesOf(retryable, 'fn main() -> Bool: retryable((0,))')).toEqual([5001]);
    expect(codesOf(retryable, 'fn f(t: (Int,)) -> Bool: retryable(t)')).toEqual([5001]);
  });

  // §4.3: a literal keeps its literal type where the expected type reaches it through the
  // conversion between a one-element tuple and its element, so the test sees the literal.
  it('takes a literal a conversion makes one its right side does not hold', async () => {
    const tupled = 'fn tupled(code: (Int,) - (0,)) -> Int: code.0';
    const both = `${retryable}\n${tupled}`;
    const body = 'const c: Int - 0 = (503,)\nif retryable(c): tupled(3) else: 0';
    expect(await mainGives('Int', body, both)).toBe(3);
    expect(codesOf(tupled, 'fn main() -> Int:\n  const c: (Int,) - (0,) = 3\n  0')).toEqual([]);
    expect(codesOf(tupled, 'fn main() -> Int: tupled(0)')).toEqual([5001]);
  });

  // §4.3 at a call: an argument's literals are fitted as the call settles them, never widened
  // first, so a difference tests the literal itself, as it does for a value written elsewhere.
  it.each([
    ['a one-element tuple', 'fn f(c: Int - 0) -> Int: 0', 'f((1,))'],
    ['a String one', 'fn f(c: String - "") -> Int: 0', 'f(("a",))'],
    ['a receiver', 'fn m(self: Int - 0) -> Int: 0', '(1,).m()'],
    ['a scalar receiver', 'fn m(self: Int - 0) -> Int: 0', '1.m()'],
    ['a pair', 'fn f(d: (Int, Int) - (0, 0)) -> Int: 0', 'f((1, 2))'],
    [
      'a meet another argument decides',
      'fn f<T>(x: (Int, Int) & T, y: T) -> Int: 0',
      'f((1, 2), (3, 4))',
    ],
  ])('takes a literal argument through %s', (_case, declaration, call) => {
    expect(codesOf(declaration, `fn main(x: Int) -> Int: ${call}`)).toEqual([]);
  });

  it('refuses a literal argument the difference takes out', () => {
    expect(codesOf('fn f(c: Int - 0) -> Int: 0', 'fn main() -> Int: f((0,))')).toEqual([5001]);
    const pair = 'fn f(d: (Int, Int) - (0, 0)) -> Int: 0';
    expect(codesOf(pair, 'fn main() -> Int: f((0, 0))')).toEqual([5001]);
  });

  // §6.2: a method call is the plain call, so a receiver of literals settles as an argument does.
  it.each([
    ['fn first<A, B>(self: (A, B)) -> A: self.0', 'const y = (1, 2).first()', 'm[3]'],
    ['fn id<T>(self: T) -> T: self', 'const y = (1, 2).id()', 'm[(3, 4)]'],
  ])('widens a receiver of literals as an argument: %s', (declaration, receiving, read) => {
    const body = `fn main() -> Int:\n  ${receiving}\n  const m = [y: 1]\n  ${read}`;
    expect(codesOf(declaration, body)).toEqual([]);
  });

  it.each([
    ['fn keyed<T>(self: T) -> Map<T, Int>: [:]', 'takes((1, 2).keyed())'],
    ['fn keyed<T>(self: T) -> Map<T, Int>: [:]', 'takes(keyed((1, 2)))'],
  ])('infers a receiver of literals as an argument: %s', (declaration, call) => {
    const takes = 'fn takes(m: Map<(Int, Int), Int>) -> Int: 0';
    expect(codesOf(declaration, takes, `fn main() -> Int: ${call}`)).toEqual([]);
  });

  it('gives a receiver of literals and an argument beside it one type', () => {
    const first = 'fn first<T>(self: T, y: T) -> T: self';
    expect(codesOf(first, 'fn main() -> (Int, Int): (1, 2).first((3, 4))')).toEqual([]);
  });

  it.each([
    ['fn m(self: &Int) -> Int: 0', '1.m()'],
    ['fn m(self: &(Int, Int)) -> Int: 0', '(1, 2).m()'],
  ])(
    'reports a literal receiver of a function changing it as no place: %s',
    (declaration, call) => {
      expect(codesOf(declaration, `fn main() -> Int: ${call}`)).toEqual([5210]);
    },
  );

  // §4.3: a literal is typed by what its value goes into, however the tuple around it is written.
  describe('a literal held open in a tuple', () => {
    const pair = 'fn f(d: (Int, Int) - (0, 0)) -> Int: 0';
    it.each([
      ['beside a name', pair, 'f((x, 2))', []],
      ['beside a name, the name second', pair, 'f((2, x))', []],
      ['in a branch', pair, 'f((1, if x > 0: 0 else: 2))', []],
      ['beside a name the difference takes out', pair, 'f((x, 0))', [5001]],
      [
        'into a difference over a type parameter',
        'fn f<T>(d: T - (0, 0)) -> Int: 0',
        'f((1, 2))',
        [],
      ],
      [
        'into a difference over a tuple holding one',
        'fn f<T>(d: (T, Int) - (0, 0)) -> Int: 0',
        'f((1, 2))',
        [],
      ],
      [
        'into a difference over a type parameter another argument gives',
        'fn f<T>(d: T - (0, 0), e: T) -> Int: 0',
        'f((1, 2), (3, 4))',
        [],
      ],
      [
        'taken out of a difference over a type parameter',
        'fn f<T>(d: T - (0, 0)) -> Int: 0',
        'f((0, 0))',
        [5001],
      ],
    ])('%s', (_case, declaration, call, codes) => {
      expect(codesOf(declaration, `fn main(x: Int) -> Int: ${call}`)).toEqual(codes);
    });

    it('in a branch of a declared value', () => {
      const body =
        'fn main(x: Int) -> Int:\n  const d: (Int, Int) - (0, 0) = (1, if x > 0: 0 else: 2)\n  0';
      expect(codesOf(body)).toEqual([]);
    });

    // §6.3: choosing sees a tuple's literals as it sees a scalar literal argument's.
    it.each([
      ['m((1, 2))', 'difference'],
      ['m((x, 2))', 'difference'],
      ['m((0, 0))', 'plain'],
      ['m((x, 0))', 'plain'],
    ])('chooses %s by its literals', async (call, chosen) => {
      const declarations = [
        'fn m(self: (Int, Int) - (0, 0)) -> String: "difference"',
        'fn m(self: (Int, Int)) -> String: "plain"',
        `fn pick(x: Int) -> String: ${call}`,
      ].join('\n');
      expect(await mainGives('String', 'pick(5)', declarations)).toBe(chosen);
    });

    // B185: a literal a later conversion decides settles to its base first.
    it.fails.each([
      ['fn only<T>(x: T - 0, y: T) -> Int: 0', 'only((1,), 2)'],
      ['fn f(d: ((Int,), Int) - ((0,), 0)) -> Int: 0', 'f((1, 2))'],
    ])('takes %s as %s (B185)', (declaration, call) => {
      expect(codesOf(declaration, `fn main() -> Int: ${call}`)).toEqual([]);
    });
  });

  // §4.5 inside a part: an element the left side takes only as a one-element tuple. Its acceptance is
  // B185's; the value the difference takes out stays refused.
  it('refuses the value a difference over a tupling element takes out', () => {
    const f = 'fn f(d: ((Int,), Int) - ((0,), 0)) -> Int: 0';
    expect(codesOf(f, 'fn main() -> Int: f((0, 0))')).toEqual([5001]);
  });

  it.each([['(String, String)'], ['(Int, String)']])(
    'takes a pair of literals where a union holds the difference beside %s',
    (other) => {
      const f = `fn f(d: ((Int, Int) - (0, 0)) | ${other}) -> Int: 0`;
      expect(codesOf(f, 'fn main() -> Int: f((1, 2))')).toEqual([]);
      expect(codesOf(f, 'fn main() -> Int: f((0, 0))')).toEqual([5001]);
    },
  );

  // A union of several differences over tuples guides by each literal whichever member is first.
  it.each([
    ['((Int, Int) - (0, 0)) | ((String, String) - ("", ""))', '("a", "b")', []],
    ['((Int, Int) - (0, 0)) | ((Int, String) - (0, ""))', '(0, "a")', []],
    ['((Int, Int) - (0, 0)) | ((String, String) - ("", ""))', '("", "")', [5001]],
  ])('takes a tuple of literals into %s as %s', (parameter, argument, codes) => {
    expect(codesOf(`fn f(d: ${parameter}) -> Int: 0`, `fn main() -> Int: f(${argument})`)).toEqual(
      codes,
    );
  });

  it('takes a pair of literals where a union holds the difference', () => {
    expect(
      codesOf('fn f(d: ((Int, Int) - (0, 0)) | String) -> Int: 0', 'fn main() -> Int: f((1, 2))'),
    ).toEqual([]);
  });

  it('takes a pair of literals where a difference is expected', () => {
    const body = 'fn main() -> Int:\n  const d: (Int, Int) - (0, 0) = (1, 2)\n  0';
    expect(codesOf(body)).toEqual([]);
  });

  // §4.5: the element is built where the type the conversion gives it to is expected.
  it("builds a one-element tuple's element where the type it converts to is expected", () => {
    expect(codesOf('fn main() -> Int:\n  const c: Array<Int> = ([],)\n  0')).toEqual([]);
  });

  // §4.5: a union of literals converts to its base on its own, a conversion of the value, so the
  // one-element tuple conversion doesn't take it too.
  it('takes no union of literals through the one-element tuple conversion', () => {
    const body = 'fn main() -> Int:\n  const k: 1 | 2 = 1\n  const c: Int - 0 = (k,)\n  0';
    expect(codesOf(body)).toEqual([5001]);
  });

  it('reads a value through its left side', async () => {
    const declaration = 'fn describe(x: any(Stringable) - Int) -> String: x.toString()';
    expect(await mainGives('String', 'describe("a") + describe(true)', declaration)).toBe('atrue');
  });

  // Merge QA ambiguity 2, ruled: a difference's items and fields read through its left side (§4.2).
  it("reads an item through its left side's tuple", async () => {
    const declarations = [
      'fn first(t: (Int, Int) - (0, 0)) -> Int: t.0',
      'fn second(t: ((Int, Int) - (0, 0))?) -> Int: t?.1 ?? 0',
    ].join('\n');
    const body = 'const p: (Int, 2) = (1, 2)\nfirst(p) * 10 + second(p)';
    expect(await mainGives('Int', body, declarations)).toBe(12);
  });

  it('is held by a `let` as written, what it takes out kept (Rule 11)', () => {
    const lines = ['fn f(x: (Int, Int) - (0, 0)) -> Int:', '  let y = x', '  const s: String = y'];
    expect(codesOf(...lines, '  1')).toContain(5001);
  });

  // Merge review round 7: refused as a write, not as an `Int` misfitting `Never`.
  it.each([
    ['an item', '(Int, Int) - (0, 0)', 'y.0 = 0'],
    ['a nested item', '((Int, Int), Int) - ((0, 0), Int)', 'y.0.1 = 0'],
  ])(
    'refuses writing %s, which could make the value one its right side holds',
    (_, type, write) => {
      const codes = codesOf(`fn f(x: ${type}) -> ${type}:`, '  let y = x', `  ${write}`, '  y');
      expect(codes).toContain(5153);
      expect(codes).not.toContain(5001);
    },
  );

  it('writes a field where its right side holds no tuple', () => {
    const type = 'T? - None';
    const lines = [`fn f<T is struct { a: Int }>(x: ${type}) -> ${type}:`, '  let y = x'];
    expect(codesOf(...lines, '  y.a = 1', '  y')).toEqual([]);
  });

  it("reads a field through its left side's struct, a generic one and a nested tuple's item", async () => {
    const declarations = [
      'struct P { a: Int, b: String }',
      'struct Box<T> { v: T }',
      'fn named(x: P? - None) -> String: x.b',
      'fn boxed(x: Box<Int>? - None) -> Int: x.v',
      'fn nested(t: ((Int, Int), String) - ((0, 0), "")) -> Int: t.0.1',
    ].join('\n');
    const body =
      'const t: ((Int, 3), String) = ((1, 3), "s")\n`${named(P{a: 1, b: "y"})}${boxed(Box{v: 5})}${nested(t)}`';
    expect(await mainGives('String', body, declarations)).toBe('y53');
  });

  it('lays out a field and a payload as its left side', async () => {
    const declarations = [
      'struct Failure { code: Int - 0 }',
      'enum Outcome:',
      '  Failed(code: Int - 0)',
      '  Done',
      'fn codeOf(o: Outcome) -> Int:',
      '  match o:',
      '    case Failed(code): code',
      '    case Done: 0',
    ].join('\n');
    expect(
      await mainGives(
        'Int',
        'Failure{code: 7}.code + codeOf(Outcome.Failed(code: 5))',
        declarations,
      ),
    ).toBe(12);
  });

  it('agrees on its layout in a generic body and at the instance (T - None at Int?)', async () => {
    const declarations = [
      'fn present<T>(x: T - None) -> T: x',
      'fn kept<T>(x: T - None) -> T - None: x',
    ].join('\n');
    expect(await mainGives('Int', '(present<Int?>(5) ?? 0) + kept<Int?>(2)', declarations)).toBe(7);
  });

  it('lays out a generic field and payload of T - None at Int? as an Int', async () => {
    const declarations = [
      'struct Kept<T> { v: T - None }',
      'enum Held<T>:',
      '  Some(x: T - None)',
      'fn heldOf(h: Held<Int?>) -> Int:',
      '  match h:',
      '    case Some(x): x',
    ].join('\n');
    const body = 'const h: Held<Int?> = Held.Some(x: 3)\nKept<Int?>{v: 4}.v + heldOf(h)';
    expect(await mainGives('Int', body, declarations)).toBe(7);
  });

  it('goes into an any, a collection and a generic function as its left side', async () => {
    const body = [
      'const c: Int - 0 = 7',
      'const xs: Array<Int - 0> = [c, 3]',
      'const s: any(Stringable) = c',
      's.toString() + String(id(c) + xs[1])',
    ].join('\n');
    expect(await mainGives('String', body, 'fn id<T>(x: T) -> T: x')).toBe('710');
  });

  // §4.2: a value of `A - P` has `A`'s guarantees, so a union holding one calls a trait function
  // on it as on `A`, directly, through a generic bound, and in a template.
  it('calls a trait function on a union holding it as a member, as on its left side', async () => {
    const declarations = [
      'fn shown(u: (Int - 0) | String) -> String: u.toString()',
      'fn bound<T is Stringable>(u: T) -> String: u.toString()',
      'fn passed(u: (String - "") | Int) -> String: bound(u)',
      'fn written(u: (Int - 0) | Bool) -> String: `${u}`',
    ].join('\n');
    const body = 'shown(3) + shown("a") + passed("b") + passed(4) + written(5) + written(true)';
    expect(await mainGives('String', body, declarations)).toBe('3ab45true');
  });

  // §4.2: a value of `Int - 0` is a value of the union member `Int - 0`, a literal too.
  it('takes a literal into a union holding it as a member', async () => {
    const body = 'const c: (Int - 0)? = 3\nconst d: Int - 0 | String = 4\n(c ?? 0) + width(d)';
    const width =
      'fn width(v: Int - 0 | String) -> Int:\n  match v:\n    case String: 0\n    case _: 4';
    expect(await mainGives('Int', body, width)).toBe(7);
  });

  it('reduces a meet or difference a recursive alias holds once its parameter is known (B138)', async () => {
    const declarations = [
      'type L<T> = (T & any(Stringable), L<T>)?',
      'type D<T> = (T - None, D<T>)?',
      'fn total(l: L<Int>) -> Int:',
      '  match l:',
      '    case (h, t): h + total(t)',
      '    case _: 0',
      'fn count(d: D<Int?>) -> Int:',
      '  match d:',
      '    case (h, t): h + count(t)',
      '    case _: 0',
    ].join('\n');
    const body = 'total((1, (2, none))) * 10 + count((3, (4, none)))';
    expect(await mainGives('Int', body, declarations)).toBe(37);
  });

  it('lays out module constants of unions holding one, none, a value and an argument', async () => {
    const declarations = [
      'const a: (Int - 0)? = none',
      'const b: Int? - 0 = 2',
      'const d: (Int - 0)? = 2',
      'fn f(x: (Int - 0)?) -> Int: x ?? 1',
    ].join('\n');
    expect(await mainGives('Int', '(a ?? 1) * 100 + (b ?? 1) * 10 + f(d)', declarations)).toBe(122);
  });

  it('lays out a module constant of a union holding one, a recursive alias too', async () => {
    const declarations = [
      'const c: (Int - 0)? = 2',
      'type L = (Int - 0, L)?',
      'const l: L = (3, (4, none))',
      'fn sum(l: L) -> Int:',
      '  match l:',
      '    case (h, t): h + sum(t)',
      '    case _: 0',
    ].join('\n');
    expect(await mainGives('Int', '(c ?? 0) + sum(l)', declarations)).toBe(9);
  });
});

describe('what a written operator refuses (§4.2)', () => {
  const retryable = 'fn retryable(code: Int - 0) -> Int: 1';
  const outcome = ['enum Outcome:', '  Failed(code: Int - 0)', '  Done'];
  const apply = 'fn apply(f: (fn(Int) -> Int?) & (fn(String) -> Int)) -> Int: f(1)';

  it.each([
    ['a literal its right side holds, as an argument', [retryable, 'fn g() -> Int: retryable(0)']],
    ['a value that may be one', [retryable, 'fn g(n: Int) -> Int: retryable(n)']],
    ['one into a constant', ['fn g() -> Int:', '  const b: Int - 0 = 0', '  1']],
    ['one into a field', ['struct F { code: Int - 0 }', 'fn g() -> F: F{code: 0}']],
    ['one into a payload', [...outcome, 'fn g() -> Outcome: Outcome.Failed(code: 0)']],
    [
      'a value of the right side of an any',
      ['fn f(x: any(Stringable) - Int) -> Int: 1', 'fn g() -> Int: f(5)'],
    ],
    [
      'none into T - None at Int?',
      ['fn p<T>(x: T - None) -> T: x', 'fn g() -> Int?: p<Int?>(none)'],
    ],
    [
      'a function meeting one side of a function meet',
      [apply, 'fn one(v: Int) -> Int?: v', 'fn g() -> Int: apply(one)'],
    ],
    [
      'a function taking a difference where its left side is passed',
      [
        'fn h(f: fn(Int) -> Int) -> Int: f(0)',
        'fn nz(n: Int - 0) -> Int: n',
        'fn g() -> Int: h(nz)',
      ],
    ],
  ])('refuses %s (5001)', (_case, lines) => {
    expect(codesOf(...lines)).toEqual([5001]);
  });

  it('takes a function taking its left side where one taking the difference is expected', () => {
    const lines = ['fn h(f: fn(Int - 0) -> Int) -> Int: f(1)', 'fn id(n: Int) -> Int: n'];
    expect(codesOf(...lines, 'fn g() -> Int: h(id)')).toEqual([]);
  });
});

describe('an extern taking a difference', () => {
  /** The keys of `main`'s externs, `declaration` called by `call` from a live `main`. */
  function keysOf(declaration: string, call: string): readonly string[] {
    const main = [
      "import * as runtime from 'runtime'",
      "import * as json from 'json'",
      'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
      'ista async fn _main() -> Int:',
    ].join('\n');
    const definition = definitionOf(declaration, main, `  ${call}`);
    return definition.functions.flatMap((each) =>
      each.kind === 'extern' && each.key.startsWith('main.') ? [each.key] : [],
    );
  }

  it('spells it in its key, written or generic', () => {
    expect(keysOf('extern fn nz(code: Int - 0) -> Int', 'nz(3)')).toEqual(['main.nz(Int - 0)']);
    expect(keysOf('extern fn ns(s: String - "") -> Int', 'ns("a")')).toEqual([
      'main.ns(String - "")',
    ]);
    expect(keysOf('extern fn em<T is json.Encodable>(x: T - None) -> Int', 'em<Int?>(3)')).toEqual([
      'main.em(T - None)',
    ]);
  });
});
