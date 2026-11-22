/**
 * Proposal 21's meets written in a type (Rule 6): a meet checks and runs end to end, an `any` type
 * met from two holding one trait twice reads through each, and a meet's items and fields read
 * through its parts laid out as tuples, structs or shapes, read only, since an instance may narrow
 * them. Split from written-operators.test.ts, which keeps the difference.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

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

  it("of type parameters meets each part's traits, called and passed to a bound", async () => {
    const declarations = [
      'fn named<U is Stringable>(u: U) -> String: u.toString()',
      'fn both<A is Stringable, B is Stringable>(x: A & B) -> String: x.toString() + named(x)',
    ].join('\n');
    expect(await mainGives('String', 'both<Int, Int>(5)', declarations)).toBe('55');
  });

  // §6.3: the function the meet's instance meets the trait with: `Int & Int?` is `Int`, and
  // `Int? & Int?` is `Int?`, whose own function takes `none` too, called or through a bound.
  it.each(['A & B', 'B & A'])(
    "of type parameters, written %s, calls its instance's function",
    async (meet) => {
      const declarations = [
        'trait Describe { fn describe(self: Self) -> String }',
        'fn describe(self: Int) -> String: "int"',
        'fn describe(self: Int?) -> String: "maybe"',
        `fn f<A is Describe, B is Describe>(x: ${meet}) -> String: x.describe()`,
        'fn named<U is Describe>(u: U) -> String: u.describe()',
        `fn g<A is Describe, B is Describe>(x: ${meet}) -> String: named(x)`,
      ].join('\n');
      const body = 'f<Int, Int?>(5) + f<Int?, Int>(5) + f<Int?, Int?>(none) + g<Int?, Int?>(5)';
      expect(await mainGives('String', body, declarations)).toBe('intintmaybemaybe');
    },
  );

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

  // At `U = { a: 1 }`, the write would store `2` in a field typed `1`.
  it('refuses writing a field one part names where another leaves it to its instance', () => {
    const f = 'fn f<T is struct { a: Int }, U>(x: T & U) -> T & U:';
    expect(codesOf(f, '  let y = x', '  y.a = 2', '  y')).toContain(5153);
  });

  it('writes a field every part names', () => {
    const f = 'fn f<T is struct { a: Int }, U is struct { a: Int }>(x: T & U) -> T & U:';
    expect(codesOf(f, '  let y = x', '  y.a = 2', '  y')).toEqual([]);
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
