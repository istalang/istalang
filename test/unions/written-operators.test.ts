/**
 * Proposal 21's written operators (phase 3b, Rule 6): a meet and a difference written in a type
 * check and run end to end, a difference laid out as its left side, and an `any` type met from two
 * holding one trait twice read through each. A value its right side holds is refused wherever a
 * difference is expected, and an extern spells a difference in its key, which stores keep.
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

describe('a meet (Rule 6)', () => {
  it('of two function types is their greatest lower bound', async () => {
    const declarations = [
      'fn apply(f: (fn(Int) -> Int?) & (fn(String) -> Int)) -> Int: f(1) + f("a")',
      'fn either(v: Int | String) -> Int:',
      '  match v:',
      '    case Int as n: n',
      '    case String: 10',
    ].join('\n');
    expect(await mainGives('Int', 'apply(either)', declarations)).toBe(11);
    expect(await mainGives('Int', 'apply(fn(v): 2)', declarations)).toBe(4);
  });

  it("of a bare any and a type parameter has both sides' guarantees", async () => {
    const declarations = [
      'fn shown<T>(x: any Stringable & T) -> String: x.toString()',
      'fn kept<T>(x: any Stringable & T) -> T: x',
    ].join('\n');
    const body = 'shown<Int>(5) + shown<Bool>(true) + kept<String>("s")';
    expect(await mainGives('String', body, declarations)).toBe('5trues');
  });

  // §4.2: `any(Stringable) & T` is "a `T` meeting `Stringable`", so it meets a bound (B149).
  it('meets the trait of its any side where a generic bound asks for it', async () => {
    const declarations = [
      'fn named<U is Stringable>(u: U) -> String: u.toString()',
      'fn passed<T>(x: any Stringable & T) -> String: named(x)',
    ].join('\n');
    expect(await mainGives('String', 'passed<Int>(5)', declarations)).toBe('5');
  });

  it("of two instantiations of one trait reads each one's field through it (B140)", async () => {
    const declarations = [
      'trait Takes<T> { take: fn(T) -> Int }',
      'struct Either { take: fn(Int | String) -> Int }',
      'fn pick(v: Int | String) -> Int:',
      '  match v:',
      '    case Int: 1',
      '    case String: 2',
      'fn takesString<T is Takes<String>>(x: T) -> Int: x.take("s")',
      'fn takesInt<T is Takes<Int>>(x: T) -> Int: x.take(0)',
    ].join('\n');
    const body = [
      'const both: any(Takes<Int>) & any(Takes<String>) = Either{take: pick}',
      'takesString(both) * 10 + takesInt(both)',
    ].join('\n');
    expect(await mainGives('Int', body, declarations)).toBe(21);
  });

  // §4.2 Collapse: a recursive alias's meet at its argument is the one written with it (B138).
  it('reduces in a recursive alias at its argument as written with it', () => {
    const declarations = ['type Q = Int & (Int, Q)?', 'type L<T> = T & (Int, L<T>)?'];
    expect(codesOf(...declarations, 'fn f(x: Q) -> String: x')).toEqual([]);
    expect(codesOf(...declarations, 'fn f(x: L<Int>) -> String: x')).toEqual([]);
  });

  it('reads a field both sides require as the meet of their field types', async () => {
    const declarations = [
      'trait Takes<T> { take: fn(T) -> Int }',
      'struct Either { take: fn(Int | String) -> Int }',
      'fn pick(v: Int | String) -> Int:',
      '  match v:',
      '    case Int: 1',
      '    case String: 2',
      'fn both(x: any(Takes<Int>) & any(Takes<String>)) -> fn(Int | String) -> Int: x.take',
    ].join('\n');
    const body = 'const f = both(Either{take: pick})\nf(0) * 10 + f("s")';
    expect(await mainGives('Int', body, declarations)).toBe(12);
  });

  // Merge QA round 2, ruled: a meet's items read through its parts, as its fields do (§4.2).
  it('reads an item through the part laid out as a tuple, the item met with what T gives', async () => {
    const declarations = [
      'fn first<T>(x: (Int, Int) & T) -> Int: x.0',
      'fn second<T>(x: ((Int, Int?) & T)?) -> Int?: x?.1',
      'fn never<T>(x: (Int, Int) & T) -> Int: x.0',
    ].join('\n');
    const body = 'first<(Int, Int)>((1, 2)) * 10 + (second<(Int, Int)>((3, 4)) ?? 0)';
    expect(await mainGives('Int', body, declarations)).toBe(14);
    // At `T = String` the meet is `Never`: no value reaches the read, which lowering still writes.
    expect(await mainGives('Int', 'never<String>(panic("unreached"))', declarations)).toMatchObject(
      { kind: 'panicked', message: 'unreached' },
    );
    expect(codesOf('fn third<T>(x: (Int, Int) & T) -> Int: x.2')).toEqual([5201]);
    expect(codesOf('fn item<T>(x: T & any(Stringable)) -> Int: x.0')).toEqual([5200]);
  });

  it('reads a field through the part laid out as a shape, the field met with what T gives', async () => {
    const declarations = [
      'fn a<T>(x: { a: Int? } & T) -> Int?: x.a',
      'fn b<T>(x: { a: { b: Int? } } & T) -> Int?: x.a.b',
    ].join('\n');
    // `{ a: Int }` narrows the field to an `Int`, read as the `Int?` the body gives.
    const narrowed = '(a<{ a: Int }>(struct{a: 4}) ?? 0)';
    const body = `${narrowed} * 100 + (a<{ a: None }>(struct{a: none}) ?? 7) * 10 + (b<{ a: { b: Int } }>(struct{a: struct{b: 5}}) ?? 0)`;
    expect(await mainGives('Int', body, declarations)).toBe(475);
    expect(
      await mainGives('Int', 'a<String>(panic("unreached")) ?? 0', declarations),
    ).toMatchObject({
      kind: 'panicked',
      message: 'unreached',
    });
    expect(codesOf('fn c<T>(x: { a: Int? } & T) -> Int: x.b')).toEqual([5013]);
  });

  // Merge review R6-1: at `T = { a: Int }` or `(Int, Int)` the write would store `none` in an `Int`.
  it.each([
    ['a field', '{ a: Int? } & T', 'y.a = none'],
    ['an item', '(Int, Int?) & T', 'y.1 = none'],
  ])('refuses writing %s read through a part, which an instance may narrow', (_, type, write) => {
    const text = `fn clear<T>(x: ${type}) -> ${type}:\n  let y = x\n  ${write}\n  y`;
    expect(codesOf(...text.split('\n'))).toContain(5153);
  });

  it("writes a field a struct constraint names, the value's own type having it", () => {
    const named = 'fn set<T is struct { a: Int? }>(x: { a: Int? } & T) -> { a: Int? } & T:';
    expect(codesOf(named, '  let y = x', '  y.a = none', '  y')).toEqual([]);
  });

  // §4.2 and §8.3: at `T = Either`, which meets `Takes<String>` only through the trait's variance
  // (as `Takes<Int | String>`), the field read through the meet's any side converts what it takes.
  it('reads its any side through variance at an instance that meets it so', async () => {
    const declarations = [
      'trait Takes<T> { take: fn(T) -> Int }',
      'struct Either { take: fn(Int | String) -> Int }',
      'fn pick(v: Int | String) -> Int:',
      '  match v:',
      '    case Int: 1',
      '    case String: 2',
      'fn takesString<T is Takes<String>>(x: T) -> Int: x.take("s")',
      'fn read<T>(x: any(Takes<String>) & T) -> Int: x.take("s")',
      'fn passed<T>(x: any(Takes<String>) & T) -> Int: takesString(x)',
    ].join('\n');
    const body = 'const e = Either{take: pick}\nread<Either>(e) * 10 + passed<Either>(e)';
    expect(await mainGives('Int', body, declarations)).toBe(22);
  });

  it("calls its any side's functions through variance, what they take and give converted", async () => {
    const declarations = [
      'trait Gives<T> { fn give(self: Self) -> T }',
      'trait Eats<T> { fn eat(self: Self, x: T) -> Int }',
      'struct Src {}',
      'fn give(self: Src) -> Int: 4',
      'struct Eater {}',
      'fn eat(self: Eater, x: Int | String) -> Int:',
      '  match x:',
      '    case Int: 1',
      '    case String: 2',
      'fn eats<U is Eats<String>>(u: U) -> Int: u.eat("s")',
      'fn given<T>(x: any(Gives<Int?>) & T) -> Int: x.give() ?? 0',
      'fn eaten<T>(x: any(Eats<String>) & T) -> Int: x.eat("s") * 10 + eats(x)',
    ].join('\n');
    expect(
      await mainGives('Int', 'given<Src>(Src) * 100 + eaten<Eater>(Eater)', declarations),
    ).toBe(422);
  });
});
