/**
 * A value's fields, items and keys through a meet's or a difference's parts (proposal 21, Rule 6;
 * §4.2, §5.2, §8.1): a value of `A - P` is an `A` and one of `A & B` a value of each part, so its
 * keys, the type a key names, what completion offers and whether a part may be written read through
 * them alike.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf, completionNamesAt, hoverCodeAt } from '../written-types.test-kit.ts';

const ab = 'struct AB { a: Int, b: String }';

describe("a difference's keys and fields, as its left side has them", () => {
  it('has the keys its struct constraint names (bug 1)', () => {
    const keyed = 'fn f<T is struct { a: Int }>(x: T - None) -> keyof(T - None): "a"';
    expect(codesOf(keyed)).toEqual([]);
  });

  it('gives a named key the field type its constraint names (bug 1)', () => {
    expect(codesOf('fn g<T is struct { a: Int }>(v: (T - None)["a"]) -> Int: v')).toEqual([]);
  });

  it("has its instance's other keys too (bug 1)", () => {
    const keys = 'fn keys<T is struct { a: Int }>(k: keyof(T - None)) -> Int: 0';
    expect(codesOf(ab, keys, 'fn main() -> Int: keys<AB>("b")')).toEqual([]);
  });

  it('reads no field of an unconstrained type (§4.2)', () => {
    expect(codesOf('fn u<T>(x: T - None) -> Int: x.a')).toEqual([5013]);
  });

  it('passes where its struct constraint is required (bug 7)', () => {
    const need = 'fn need<S is struct { a: Int }>(s: S) -> Int: s.a';
    expect(codesOf(need, 'fn f<T is struct { a: Int }>(x: T - None) -> Int: need(x)')).toEqual([]);
  });
});

describe("a meet's keys, as its parts have them", () => {
  it('has the keys of its shape part (bug 1)', () => {
    const keyed = 'fn m<T is struct { a: Int }>(x: { a: Int } & T) -> keyof({ a: Int } & T): "a"';
    expect(codesOf(keyed)).toEqual([]);
  });

  it('reads and writes the field its mapped part lists', () => {
    const copy = 'type Copy<S is struct> = { [F in keyof(S)]: S[F] }';
    const f = 'fn f<T is struct { a: Int }, U>(x: Copy<T> & U) -> Int:';
    expect(codesOf(copy, f, '  x.a')).toEqual([]);
    expect(codesOf(copy, f, '  let y = x', '  y.a = 2', '  0')).toContain(5153);
  });
});

describe('a meet inside a difference, read through both', () => {
  const nested = '({ a: Int } & T) - None';

  it('has the keys and the field type of its shape part', () => {
    const keyed = `fn k<T>(x: ${nested}) -> keyof(${nested}): "a"`;
    expect(codesOf(keyed, `fn f<T>(v: (${nested})["a"]) -> Int: v`)).toEqual([]);
  });

  it('offers the field of its shape part', () => {
    expect(completionNamesAt(`fn f<T>(x: ${nested}) -> Int: x.‸`)).toContain('a');
  });

  // A part that leaves the field open may narrow it in an instance (`{ a: 1, b: Int }` holding
  // `2`), and parts naming it may meet to a narrower type than the entry (`{ a: Int }` holding
  // `none`): the generic would write a value the instance doesn't hold.
  it.each([
    ['T', '(T & { a: Int, b: Int }) - None', 'struct { a: Int }', '2'],
    ['T', '{ a: Int? } & T', 'struct { a: Int? }', 'none'],
    ['T is struct { a: Int? }', 'T & { a: Int }', 'struct { a: Int? }', 'none'],
    ['T is struct { a: Int }', 'T & { a: 1 }', 'struct { a: Int }', '2'],
    ['T is struct { a: Int }, U', 'T & U', 'struct { a: Int }', '2'],
  ])(
    'with <%s>, refuses %s where %s, whose field it writes, is required (5134)',
    (parameter, type, model, value) => {
      const set = `fn set<S is ${model}>(s: S) -> S:\n  let y = s\n  y.a = ${value}\n  y`;
      const f = `fn f<${parameter}>(x: ${type}) -> Int:\n  set(x)\n  0`;
      expect(codesOf(set, f)).toEqual([5134]);
    },
  );

  const set = 'fn set<S is struct { a: Int }>(s: S) -> S:\n  let y = s\n  y.a = 2\n  y';

  it.each([
    ['T is struct { a: Int }, U is struct { a: Int }', 'T & U'],
    ['T is struct { a: Int }', 'T & { a: Int, b: Int }'],
  ])(
    'with <%s>, passes %s, whose every part has the field exactly as required',
    (parameter, type) => {
      expect(codesOf(set, `fn f<${parameter}>(x: ${type}) -> Int: set(x).a`)).toEqual([]);
    },
  );

  it.each([
    ['T is struct { a is Stringable }', 'T & { a: Int }'],
    ['T is struct { a is Stringable }, U is struct { a: Int }', 'T & U'],
    ['T is struct { a is Stringable }, U is struct { a is Stringable }', 'T & U'],
  ])("with <%s>, passes %s, whose field meets the entry's trait", (parameter, type) => {
    const show = 'fn show<S is struct { a is Stringable }>(s: S) -> String: s.a.toString()';
    expect(codesOf(show, `fn f<${parameter}>(x: ${type}) -> String: show(x)`)).toEqual([]);
  });

  it('writes the field through the generic in the instance it runs', async () => {
    const declarations = [
      set,
      'struct P { a: Int, b: Int }',
      'fn f<T is struct { a: Int }, U is struct { a: Int }>(x: T & U) -> Int: set(x).a',
    ].join('\n');
    expect(await mainGives('Int', 'f<P, P>(P { a: 1, b: 3 })', declarations)).toBe(2);
  });

  it('refuses where the constraint reaches the fields it leaves unnamed', () => {
    const others = 'fn need<S is struct { a: Int, [_]: Int }>(s: S) -> Int: s.a';
    const f =
      'fn f<T is struct { a: Int, [_]: Int }, U is struct { a: Int, [_]: Int }>(x: T & U) -> Int: need(x)';
    expect(codesOf(others, f)).toEqual([5134]);
  });
});

describe('what completion offers through the parts (bug 2)', () => {
  it("offers a tuple difference's items", () => {
    const names = completionNamesAt('fn f(t: (Int, Int) - (0, 0)) -> Int: t.‸');
    expect(names).toEqual(expect.arrayContaining(['0', '1']));
  });

  it("offers the fields of a meet's shape part", () => {
    expect(completionNamesAt('fn f<T>(x: { a: Int? } & T) -> Int?: x.‸')).toContain('a');
  });

  it('shows on hover the bounds a meet is known by through its parts', () => {
    const shows = [
      'trait Shows:',
      '  fn show(self: Self) -> String',
      'fn show(self: Int) -> String: "i"',
    ];
    const code = hoverCodeAt(...shows, 'fn f<T is Shows>(x: T & Int) -> Int: x‸');
    expect(code).toEqual(['(variable) x: T & Int is Shows']);
  });

  it('offers no field of a union, which reads none (§4.2)', () => {
    const lines = ['struct A { a: Int }', 'struct B { a: Int }', 'fn f(x: A | B) -> Int: x.‸'];
    expect(completionNamesAt(...lines)).not.toContain('a');
  });
});

describe('a meet over a difference, read through both', () => {
  const type = 'T & ((Int, Int) - (0, 0))';

  it('has the items of the difference it meets', () => {
    expect(codesOf(`fn sum<T>(x: ${type}) -> Int: x.0 + x.1`)).toEqual([]);
  });

  it('reads JSON as the difference its instance is, taking out what it takes out', async () => {
    const declarations = [
      "import * as json from 'json'",
      'fn read<T>(text: String) -> String:',
      `  match json.parse<${type}>(text):`,
      '    case Ok(v): "read"',
      '    case Err(e): "refused"',
    ].join('\n');
    const body = 'read<(Int, Int)>("[1,0]") + read<(Int, Int)>("[0,0]")';
    expect(await mainGives('String', body, declarations)).toBe('readrefused');
  });
});

describe('an optional read of a value whose layout an instance decides', () => {
  it('refuses `??` on a type parameter, which may be no optional (5406)', () => {
    expect(codesOf('fn f<T>(x: T) -> T: x ?? x')).toEqual([5406]);
  });

  it('takes `??` apart on an optional type parameter', () => {
    expect(codesOf('fn f<T>(x: T?, y: T) -> T: x ?? y')).toEqual([]);
  });
});

describe('a part read through a value, written', () => {
  it.each([
    ['an any value', 'trait Has:\n  a: Int', 'fn f(x: &any(Has)):\n  x.a = 1'],
    ['a type parameter', 'trait Has:\n  a: Int', 'fn f<T is Has>(x: &T):\n  x.a = 1'],
  ])('refuses a field a trait requires, through %s (5152)', (_, trait, write) => {
    expect(codesOf(trait, write)).toEqual([5152]);
  });

  it('refuses one a trait requires through a difference over a type parameter (5152)', () => {
    const write = 'fn f<T is Has>(x: T - None):\n  let y = x\n  y.a = 1';
    expect(codesOf('trait Has:\n  a: Int', write)).toContain(5152);
  });
});
