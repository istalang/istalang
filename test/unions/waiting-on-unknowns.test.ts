/**
 * A value given for a meet or a difference over a type not known yet bounds it below by its type,
 * as one given for the type does (§4.2), and goes in as the meet or the difference is at the type
 * the call settles, counting for no overload it doesn't fit then. A type match on one waits for the
 * instantiation, as one on a type computed from one does (Rule 2), the instance taking its case.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

describe('a meet or a difference over a type not known yet', () => {
  const first = 'fn first<T>(x: T & Int, y: T) -> T: y';

  it('takes a value once another argument has given its variable (bug 5)', async () => {
    expect(await mainGives('Int', 'first(1, 2)', first)).toBe(2);
    expect(await mainGives('Int', 'first(1, 2)', 'fn first<T>(x: T - None, y: T) -> T: y')).toBe(2);
  });

  // Each argument gives `T` its type, as `fn g<T>(x: T, y: T)` called `g(1, "a")` does.
  it('asks for the variable two values give types that do not join', () => {
    expect(codesOf(first, 'fn main() -> String: first(1, "a")')).toEqual([5100]);
  });

  // Merge QA: a value of a meet over another parameter goes in once `y` gives `T`.
  it('takes a value of a meet over another type parameter once its variable is given', () => {
    expect(codesOf(first, 'fn call<U>(v: U & Int, y: U) -> U: first(v, y)')).toEqual([]);
  });

  // §4.2: a value given for one bounds its variable below by its type, as a value given for the
  // variable does, and goes in as the meet or the difference is at that type.
  describe('infers its variable from a value given for it', () => {
    it.each([
      ['a difference', 'fn only<T>(x: T - None) -> Int: 0', 'only(1)'],
      ['a difference inside an array', 'fn only<T>(x: Array<T - None>) -> Int: 0', 'only([1])'],
      ['a meet', 'fn only<T>(x: T & Int) -> Int: 0', 'only(1)'],
      ['a meet given a value of a meet', 'fn only<T>(x: T & Int) -> Int: 0', 'only(v)'],
      ['a difference given a value of one', 'fn only<T>(x: (T & Int) - 0) -> Int: 0', 'only(w)'],
    ])('through %s', (_case, declaration, call) => {
      const caller = `fn call<U>(v: U & Int, w: (U & Int) - 0) -> Int: ${call}`;
      expect(codesOf(declaration, caller)).toEqual([]);
    });

    // The variable is what is given, and the meet or the difference at it may not take the value.
    it.each([
      ['a difference taking out what is given', 'fn only<T>(x: T - None) -> Int: 0', 'only(n)'],
      ['a meet converting a value whole', 'fn only<T>(x: T & (Int,)) -> Int: 0', 'only(1)'],
      ['a meet untupling a value', 'fn only<T>(x: T & Int) -> Int: 0', 'only((1,))'],
    ])('refuses a value through %s', (_case, declaration, call) => {
      expect(codesOf(declaration, `fn call(n: Int?) -> Int: ${call}`)).toEqual([5001]);
    });
  });

  // A conversion making another value (§4.5) applies to the value whole, once `T` is given; `x`
  // gives `T` too, so only a `T` written takes `1` as a `(Int,)`.
  it('converts the value whole once its variable is given', async () => {
    const tupled = 'fn f<T>(x: T & (Int,), y: T) -> Int: x.0';
    expect(await mainGives('Int', 'f<(Int,)>(1, (2,))', tupled)).toBe(1);
    expect(codesOf(tupled, 'fn main() -> Int: f(1, (2,))')).toEqual([5001]);
  });

  // Among overloads that apply, one whose argument the meet doesn't take at the variable it gives
  // counts for none; applying alone, it is chosen, and the misfit reported.
  it('counts for no overload where the meet at the variable given refuses the value', async () => {
    const beside = 'fn f<T>(x: T & (Int,)) -> Int: 0\nfn f(x: Int?) -> Int: 1';
    expect(await mainGives('Int', 'f(1)', beside)).toBe(1);
    for (const other of ['fn f(x: String) -> Int: 1', 'fn f(a: Int, b: Int) -> Int: 1']) {
      const alone = `fn f<T>(x: T & (Int,)) -> Int: 0\n${other}`;
      expect(codesOf(alone, 'fn main() -> Int: f(1)')).toEqual([5001]);
    }
  });

  // A method's receiver waits as any argument does, and its other arguments give `T` (§6.2).
  it.each([
    ['a meet', 'T & Int'],
    ['a difference', 'T - None'],
  ])('takes a receiver of %s once another argument gives its variable', (_case, self) => {
    const declarations = `fn m<T>(self: ${self}, y: T) -> Int: 0\nfn m(self: Int, y: String) -> Int: 1`;
    expect(codesOf(declarations, 'fn main() -> Int: 1.m(2)')).toEqual([]);
    expect(codesOf(declarations, 'fn main() -> Int: m(1, 2)')).toEqual([]);
  });

  // A call's result over a variable it is finding waits for it, then fits: `T = Int` makes
  // `T - None` and `T & Int` an `Int`.
  it.each([
    ['a difference', 'T - None'],
    ['a meet', 'T & Int'],
  ])('takes a result of %s once its variable is found', (_case, result) => {
    const declarations = `fn mk<T>(y: T) -> ${result}: panic("")\nfn take(x: Int) -> Int: x`;
    expect(codesOf(declarations, 'fn main() -> Int: take(mk(1))')).toEqual([]);
  });

  // A value of a meet is a value of each part (Rule 6): one over the enclosing body's parameter
  // gives `T` through the part decided now, as `f<Int>(v)` writes it; a difference, its left side.
  it.each([
    ['a tuple', '(T, Int)', 'U & (Int, Int)'],
    ['an array', 'Array<T>', 'U & Array<Int>'],
    ['a struct', 'Box<T>', 'U & Box<Int>'],
    ['a difference', '(T, Int)', '(U & (Int, Int)) - (0, 0)'],
  ])(
    'infers from a value of a meet over the enclosing parameter, into %s',
    (_case, taken, given) => {
      const declarations = `struct Box<T> { v: T }\nfn f<T>(x: ${taken}) -> Int: 0`;
      expect(codesOf(declarations, `fn g<U>(v: ${given}) -> Int: f(v)`)).toEqual([]);
    },
  );

  // §6.3: the more specific as declared wins, so the two never tie.
  it('coexists with an overload taking its variable whole, which is less specific', async () => {
    const declarations = 'fn f<T>(x: T & Int) -> Int: 0\nfn f<U>(x: U) -> Int: 1';
    expect(codesOf(declarations)).toEqual([]);
    expect(await mainGives('Int', 'f(1) * 10 + f("a")', declarations)).toBe(1);
  });

  // §4.2: wherever it stands, its variable takes what the variable alone would take there, as
  // TypeScript infers: an invariant argument equates it, a function's parameter gives it its type.
  it.each([
    ['an invariant argument', 'Cell<T & Int>', 'Cell<Int>'],
    ['an invariant difference', 'Cell<T - None>', 'Cell<Int>'],
    ['a function type held invariantly', 'Cell<fn(T & Int) -> Int>', 'Cell<fn(Int) -> Int>'],
    ['a recursive alias held invariantly', 'Cell<List<T & Int>>', 'Cell<List<Int>>'],
    ["a function's parameter", 'fn(T & Int) -> Int', 'fn(Int) -> Int'],
    ["a function's parameter given a union", 'fn(T & Int) -> Int', 'fn(Int?) -> Int'],
    ["a function's difference parameter given a union", 'fn(T - None) -> Int', 'fn(Int?) -> Int'],
    [
      "a function's difference parameter given a wider union",
      'fn(T - None) -> Int',
      'fn(Int | String) -> Int',
    ],
  ])('infers its variable through %s', (_case, held, given) => {
    const declarations = [
      'type List<T> = (T, List<T>)?',
      'struct Cell<T> { put: fn(T) -> T }',
      `fn only<T>(x: ${held}) -> Int: 0`,
      `fn given(v: ${given}) -> Int: only(v)`,
    ].join('\n');
    expect(codesOf(declarations)).toEqual([]);
  });

  // A function value's parameters are matched exactly, which infers through the meet too, so the
  // more specific as declared is chosen, as `f(1)` chooses it (§6.3).
  it('chooses a function value through its meet as a call does', async () => {
    const declarations = 'fn f<T>(x: T & Int) -> String: "meet"\nfn f<U>(x: U) -> Bool: true';
    expect(await mainGives('String', 'const g: fn(Int) -> String = f\ng(1)', declarations)).toBe(
      'meet',
    );
  });

  // B163 did not reproduce: lowering writes the codec of the instance's own type.
  it('reads JSON as the instance it is, not as its known part', async () => {
    const declarations = [
      "import * as json from '/std/json'",
      'fn read<T>(text: String) -> String:',
      '  match json.parse<T & (Int, Int)>(text):',
      '    case Ok(v): "read"',
      '    case Err(e): "refused"',
    ].join('\n');
    expect(
      await mainGives(
        'String',
        'read<(1 | 2, Int)>("[2,0]") + read<(1 | 2, Int)>("[3,0]")',
        declarations,
      ),
    ).toBe('readrefused');
  });
});

/** Type `match`es whose cases a subject over `T` takes only once `T` is known (§4.6). */
const matches = [
  'struct S { a: Int }',
  'type Named<T> = match T:',
  '  case Int: String',
  '  case _: Bool',
  'type Has<T> = match T:',
  '  case struct { a: Int }: String',
  '  case _: Bool',
  'type Shown<T> = match T:',
  '  case infer U is Stringable: String',
  '  case _: Bool',
  'type Listed<T> = match T:',
  '  case _: Array<T>',
];

describe('a type match on a meet or a difference over a type not known yet (bug 6)', () => {
  it.each([
    ['a meet against a type', 'Named<T & Int>', 'T & Int', 'true'],
    ['a difference against a type', 'Named<T - None>', 'T - None', 'true'],
    ['a meet against a struct constraint', 'Has<T & S>', 'T & S', 'true'],
    ['a difference against a struct constraint', 'Has<T - None>', 'T - None', 'true'],
    ['a difference against a constrained variable', 'Shown<T - None>', 'T - None', 'true'],
    ['a meet against a constrained variable', 'Shown<T & S>', 'T & S', 'true'],
    ['a meet, which may become a union', 'Listed<T & Int>', 'T & Int', '[x]'],
    ['a difference, which may become a union', 'Listed<T - None>', 'T - None', '[x]'],
  ])('takes no case in the generic body: %s', (_case, use, subject, value) => {
    expect(codesOf(...matches, `fn f<T>(x: ${subject}) -> ${use}: ${value}`)).toEqual([5001]);
  });

  it.each([
    ['Named<T & Int>', 'T & Int', 'f<Int>(1, "s")', 's'],
    ['Has<T & S>', 'T & S', 'f<S>(S{a: 1}, "s")', 's'],
    ['Shown<T - None>', 'T - None', 'f<Int?>(1, "s")', 's'],
    ['Listed<T - None>', 'T - None', 'f<Int?>(1, [2]).length().toString()', '1'],
  ])('takes the case its instance matches: %s', async (use, subject, call, gives) => {
    const declarations = [...matches, `fn f<T>(x: ${subject}, n: ${use}) -> ${use}: n`].join('\n');
    expect(await mainGives('String', call, declarations)).toBe(gives);
  });
});
