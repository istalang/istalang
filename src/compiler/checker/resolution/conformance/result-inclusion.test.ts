/**
 * Every requirement's result is met by inclusion (proposal 22, Rule 1): a witness whose result is
 * within the required one meets it, its value converted where the two are laid out apart, through a
 * type parameter and through an `any` value alike.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const sources = [
  'trait Source:',
  '  fn items(self: Self) -> Array<Int?>',
  '  fn get first(self: Self) -> Int?',
  '  fn get all(self: Self) -> Array<Int?>',
  '',
  'struct Stored:',
  '  first: Int',
  '  all: Array<Int>',
  '',
  'fn items(self: Stored) -> Array<Int>: self.all',
  '',
  'struct Made:',
  '  n: Int',
  '',
  'fn items(self: Made) -> Array<Int>: [self.n, self.n]',
  'fn get first(self: Made) -> Int: self.n',
  'fn get all(self: Made) -> Array<Int>: [self.n]',
  '',
  'fn count(xs: Array<Int?>) -> Int: xs.map(fn x: x ?? 0).reduce(0, fn(a, b): a + b)',
  '',
  'fn total<S: Source>(s: S) -> Int: count(s.items()) + (s.first ?? 0) + count(s.all)',
  '',
  'fn anyTotal(s: any(Source)) -> Int: count(s.items()) + (s.first ?? 0) + count(s.all)',
].join('\n');

describe("a requirement's result is met by inclusion (proposal 22, Rule 1)", () => {
  it('converts a witness giving Array<Int> where Array<Int?> is required, generic and through any', async () => {
    const body = [
      'const stored = Stored{first: 1, all: [2, 3]}',
      'const made = Made{n: 4}',
      '[total(stored), anyTotal(stored), total(made), anyTotal(made)]',
    ].join('\n');
    expect(await mainGives('Array<Int>', body, sources)).toEqual([11, 11, 16, 16]);
  });

  it('takes a literal field and a literal result where their base is required', async () => {
    const declarations = [
      'trait Priced:\n  fn get price(self: Self) -> Int\n  fn cost(self: Self) -> Int',
      'struct P:\n  price: 1',
      'fn cost(self: P) -> 1: 1',
      'fn sum<T: Priced>(t: T) -> Int: t.price + t.cost()',
      'fn sumAny(t: any(Priced)) -> Int: t.price + t.cost()',
    ].join('\n\n');
    expect(
      await mainGives('Array<Int>', '[sum(P{price: 1}), sumAny(P{price: 1})]', declarations),
    ).toEqual([2, 2]);
  });

  it('refuses a result outside the required one', () => {
    const program = [
      'trait Priced:\n  fn get price(self: Self) -> Int\n  fn cost(self: Self) -> Int',
      'struct Wide:\n  price: Int?',
      'fn cost(self: Wide) -> Int?: 1',
      'fn sum<T: Priced>(t: T) -> Int: t.price + t.cost()',
      'fn subject():\n  _ = sum(Wide{price: 1})',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual([checkerDiagnostics.notConforming.code]);
  });

  it('takes a result no value has into any required one, as it takes Never', () => {
    const program = [
      'struct Void:\n  never: Never',
      'trait Shown:\n  fn shown(self: Self) -> any(Stringable)',
      'struct Stuck:\n  void: Void',
      'fn shown(self: Stuck) -> Void: self.void',
      'fn show<T: Shown>(t: T) -> any(Stringable): t.shown()',
      'fn held(v: Void) -> any(Stringable): v',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual([]);
  });
});
