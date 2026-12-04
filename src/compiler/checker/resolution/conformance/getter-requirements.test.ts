/**
 * The edges of a trait's getter requirement and of witnesses fitting as function values (proposal
 * 22, Rule 1) that `field-getters.test.ts` and `witness-fitting.test.ts` leave open: what is still
 * refused, the requirements operators and loops read, and the std's codec, whose `toJson` a witness
 * giving less than `Json` now meets.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const priced = 'trait Priced:\n  fn get price(self: Self) -> Int';

/** The codes checking `declarations` beside a `subject` of `body` reports. */
function codesOf(declarations: string, body: string): readonly number[] {
  return reported(`${declarations}\n\nfn subject():\n  ${body}\n`).codes;
}

describe('a getter requirement is met by a stored field of a struct, never of a shared one', () => {
  it('refuses a shared struct whose field is read with `->`', () => {
    const declarations = [
      priced,
      'shared struct Lease:\n  price: Int',
      'fn priceOf<T: Priced>(t: T) -> Int: t.price',
    ].join('\n\n');
    expect(codesOf(declarations, '_ = priceOf(Lease{price: 1})')).toContain(
      checkerDiagnostics.notConforming.code,
    );
  });

  it('refuses a stored field whose type is wider than the getter gives', () => {
    const declarations = [
      priced,
      'struct Wide:\n  price: Int?',
      'fn priceOf<T: Priced>(t: T) -> Int: t.price',
    ].join('\n\n');
    expect(codesOf(declarations, '_ = priceOf(Wide{price: 1})')).toEqual([
      checkerDiagnostics.notConforming.code,
    ]);
  });
});

describe('a getter requirement is read, never written', () => {
  it('refuses an assignment to it through a type parameter', () => {
    const declarations = `${priced}\n\nfn reprice<T: Priced>(t: T):\n  t.price = 3`;
    expect(codesOf(declarations, '_ = 1')).toEqual([checkerDiagnostics.requiredFieldChanged.code]);
  });
});

describe('a getter requirement beside others', () => {
  it('reads at the meet of the traits requiring it, a field and a getter alike', async () => {
    const declarations = [
      'trait A:\n  fn get x(self: Self) -> Int',
      'trait B:\n  x: Int?',
      'struct Stored:\n  x: 1',
      'struct Made:\n  n: Int',
      'fn get x(self: Made) -> 1: 1',
      'fn bump<T: A & B>(t: T) -> Int: t.x + 1',
    ].join('\n\n');
    expect(
      await mainGives('Array<Int>', '[bump(Stored{x: 1}), bump(Made{n: 9})]', declarations),
    ).toEqual([2, 2]);
  });
});

describe('a requirement an operator or a loop reads, met by a witness giving less', () => {
  it('meets a requirement through the one an operator reads, as an index giving less', async () => {
    const declarations = 'fn second<C: Indexable<Int, Int?>>(c: C) -> Int: c[1] ?? 0';
    expect(await mainGives('Int', 'second([4, 5])', declarations)).toBe(5);
  });

  it('meets an iteration cursor giving less, through a type parameter and an any value', async () => {
    const declarations = [
      'fn sum<C: Iterable<Int?>>(c: C) -> Int:\n  let t = 0\n  for x in c: t += x ?? 0\n  t',
      'fn sumAny(c: any(Iterable<Int?>)) -> Int:\n  let t = 0\n  for x in c: t += x ?? 0\n  t',
    ].join('\n\n');
    expect(await mainGives('Array<Int>', '[sum([4, 5]), sumAny([4, 5])]', declarations)).toEqual([
      9, 9,
    ]);
  });
});

describe('a `toJson` giving less than Json is a codec', () => {
  it.each([
    ['String', '"hi"', '"hi"'],
    ['Array<Int>', '[1, 2]', '[1,2]'],
  ])('writes what a witness giving %s gives', async (result, value, written) => {
    const declarations = [
      "import stringify from '/std/json'",
      'struct Point:\n  x: Int',
      `fn toJson(self: Point) -> ${result}: ${value}`,
    ].join('\n');
    expect(await mainGives('String', 'stringify([Point{x: 1}][0])', declarations)).toBe(written);
    expect(await mainGives('String', 'stringify([Point{x: 1}])', declarations)).toBe(
      `[${written}]`,
    );
  });
});

describe('a witness fitting as a function value, at the edges (proposal 22, Rule 1; §6.4)', () => {
  const struct = 'struct P:\n  n: Int';

  it.each([
    [
      'a parameter taking an any type where an Int is passed',
      'trait T:\n  fn f(self: Self, a: Int) -> Int',
      'fn f(self: P, a: any(Stringable)) -> Int: a.toString().length()',
      's.f(7)',
      1,
    ],
    [
      'a tuple parameter wider in one item',
      'trait T:\n  fn f(self: Self, a: (Int, Int)) -> Int',
      'fn f(self: P, a: (Int?, Int)) -> Int: (a.0 ?? 0) + a.1',
      's.f((1, 2))',
      3,
    ],
    [
      'several parameters wider at once',
      'trait T:\n  fn f(self: Self, a: Int, b: Array<Int>) -> Int',
      'fn f(self: P, a: Int?, b: Array<Int?>) -> Int: self.n + (a ?? 0) + b.length()',
      's.f(1, [2, 3])',
      4,
    ],
    [
      'a result function taking more and giving less (a result is covariant, its parameter contravariant)',
      'trait T:\n  fn f(self: Self) -> fn(Int) -> Int?',
      'fn f(self: P) -> fn(Int?) -> Int: fn x: (x ?? 0) + 1',
      's.f()(2) ?? 0',
      3,
    ],
    [
      'a function parameter whose own result is wider',
      'trait T:\n  fn f(self: Self, cb: fn() -> Int) -> Int',
      'fn f(self: P, cb: fn() -> Int?) -> Int: cb() ?? 0',
      's.f(fn(): 5)',
      5,
    ],
  ])(
    'meets with %s, through a type parameter and an any value',
    async (_, ...[trait, witness, call, gives]) => {
      const declarations = [
        trait,
        struct,
        witness,
        `fn generic<S: T>(s: S) -> Int: ${call}`,
        `fn dynamic(s: any(T)) -> Int: ${call}`,
      ].join('\n\n');
      expect(
        await mainGives('Array<Int>', '[generic(P{n: 1}), dynamic(P{n: 1})]', declarations),
      ).toEqual([gives, gives]);
    },
  );

  it("follows a future's value where the witness gives a value narrower than the required one", async () => {
    const declarations = [
      'trait T:\n  ista async fn run(self: Self, x: Int) -> Array<Int?>',
      struct,
      'ista async fn run(self: P, x: Int?) -> Array<Int>: [self.n + (x ?? 0)]',
      'ista async fn generic<S: T>(s: S) -> Int: ((await s.run(4))[0]) ?? 0',
      'ista async fn dynamic(s: any(T)) -> Int: ((await s.run(4))[0]) ?? 0',
    ].join('\n\n');
    expect(
      await mainGives(
        'Array<Int>',
        '[await generic(P{n: 1}), await dynamic(P{n: 2})]',
        declarations,
      ),
    ).toEqual([5, 6]);
  });

  it.each([
    [
      'two witnesses neither closer than the other',
      'fn f(self: P, a: Int?) -> Int: 1\nfn f(self: P, a: Int | String) -> Int: 2',
      'trait T:\n  fn f(self: Self, a: Int) -> Int',
    ],
    [
      'an async witness where a plain function is required',
      'ista async fn f(self: P) -> Int: 1',
      'trait T:\n  fn f(self: Self) -> Int',
    ],
    [
      'a narrower parameter of an async witness',
      'ista async fn f(self: P, a: Int) -> Int: 1',
      'trait T:\n  ista async fn f(self: Self, a: Int?) -> Int',
    ],
    [
      'a function result that takes less where the requirement gives one taking more',
      'fn f(self: P) -> fn(Int) -> Int: fn x: x',
      'trait T:\n  fn f(self: Self) -> fn(Int?) -> Int',
    ],
  ])('refuses %s', (_, witness, trait) => {
    const declarations = [trait, struct, witness, 'fn use<S: T>(s: S) -> Int: 1'].join('\n\n');
    expect(codesOf(declarations, '_ = use(P{n: 1})')).toEqual([
      checkerDiagnostics.notConforming.code,
    ]);
  });
});
