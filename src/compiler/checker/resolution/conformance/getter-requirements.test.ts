/**
 * The edges of a trait's getter requirement and of results met by inclusion (proposal 22, Rule 1)
 * that `field-getters.test.ts` and `result-inclusion.test.ts` leave open: what is still refused,
 * and the std's codec, whose `toJson` a witness giving less than `Json` now meets.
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

describe('a requirement keeps its parameters as written, its result by inclusion', () => {
  it('refuses a witness taking a wider parameter', () => {
    const declarations = [
      'trait Takes:\n  fn take(self: Self, x: Int) -> Int',
      'struct P:\n  n: Int',
      'fn take(self: P, x: Int?) -> Int: 1',
      'fn use<T: Takes>(t: T) -> Int: t.take(1)',
    ].join('\n\n');
    expect(codesOf(declarations, '_ = use(P{n: 1})')).toEqual([
      checkerDiagnostics.notConforming.code,
    ]);
  });

  it('refuses a declared struct where an anonymous struct type is required', () => {
    const declarations = [
      'struct Named:\n  x: Int',
      'trait Gives:\n  fn give(self: Self) -> struct { x: Int }',
      'struct P:\n  n: Int',
      'fn give(self: P) -> Named: Named{x: 1}',
      'fn use<T: Gives>(t: T) -> Int: t.give().x',
    ].join('\n\n');
    expect(codesOf(declarations, '_ = use(P{n: 1})')).toEqual([
      checkerDiagnostics.notConforming.code,
    ]);
  });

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
