/**
 * A meet or a difference over a type not known yet: a value given for one bounds the type through
 * its parts (§8.1), and a type match on one waits for the instantiation, as one on a type computed
 * from one does (Rule 2), the instance taking its case.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

describe('a meet over a type not known yet', () => {
  const first = 'fn first<T>(x: T & Int, y: T) -> T: y';

  it('infers its variable from a value given for it (bug 5)', async () => {
    expect(await mainGives('Int', 'first(1, 2)', first)).toBe(2);
  });

  it('refuses a value its variable would settle no meet of', () => {
    expect(codesOf(first, 'fn main() -> Int: first(1, "a")')).toEqual([5100]);
  });

  // Merge QA: a value whose type is itself a meet over another parameter is a value of each part
  // (§8.1, Rule 6), so it bounds `T` as `first<U>(v, y)` writes it; 5001 today.
  it('infers its variable from a value of a meet over another type parameter', () => {
    expect(codesOf(first, 'fn call<U>(v: U & Int, y: U) -> U: first(v, y)')).toEqual([]);
    expect(
      codesOf('fn one<T>(x: T & Int) -> Int: 0', 'fn call<U>(v: U & Int) -> Int: one(v)'),
    ).toEqual([]);
    expect(
      codesOf(
        'fn one<T>(x: (T & Int) - 0) -> Int: 0',
        'fn call<U>(v: (U & Int) - 0) -> Int: one(v)',
      ),
    ).toEqual([]);
  });

  // A conversion making another value (§4.5, §5.2) is chosen by the part known now and applies to
  // the value as a whole, once, the one value it makes bounding `T` (§8.1).
  it('converts the value whole, never for one part', async () => {
    expect(codesOf('fn f<T>(x: T & Int) -> Int: 0', 'fn main() -> Int: f((1,))')).toEqual([]);
    expect(await mainGives('Int', 'f(1)', 'fn f<T>(x: T & (Int,)) -> Int: x.0')).toBe(1);
    expect(
      codesOf('fn f<T>(x: T & (Int,), y: T) -> Int: 0', 'fn main() -> Int: f(1, (2,))'),
    ).toEqual([]);
    const shaped = 'struct P { x: Int }\nfn f<T>(x: T & { x: Int }) -> Int: x.x';
    expect(await mainGives('Int', 'f(P{x: 4})', shaped)).toBe(4);
    const overloaded = 'fn f<T>(x: T & (Int,)) -> Int: 0\nfn f(x: String) -> Int: 1';
    expect(codesOf(overloaded, 'fn main() -> Int: f(1)')).toEqual([]);
  });

  it('infers as a difference over one does', async () => {
    expect(await mainGives('Int', 'first(1, 2)', 'fn first<T>(x: T - None, y: T) -> T: y')).toBe(2);
  });

  describe('bounded by its own value, with no other argument giving it (§8.1)', () => {
    it.each([
      ['a difference over it', 'fn only<T>(x: T - None) -> Int: 0', 'only(1)'],
      [
        'a difference over it inside an array',
        'fn only<T>(x: Array<T - None>) -> Int: 0',
        'only([1])',
      ],
      ['a meet over it', 'fn only<T>(x: T & Int) -> Int: 0', 'only(1)'],
    ])('infers it through %s', (_case, declaration, call) => {
      expect(codesOf(declaration, `fn main() -> Int: ${call}`)).toEqual([]);
    });

    it('refuses its result where it is no value of the type expected', () => {
      const declaration = 'fn kept<T>(y: T & Int) -> T & Int: y';
      expect(codesOf(declaration, 'fn main() -> String: kept(1)')).toEqual([5001]);
    });
  });

  // B163 did not reproduce: lowering writes the codec of the instance's own type.
  it('reads JSON as the instance it is, not as its known part', async () => {
    const declarations = [
      "import * as json from 'json'",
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
