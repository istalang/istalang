/**
 * Phase 7d, read black box from the spec: a struct type bound settles on the struct type for a
 * declared struct and refuses what isn't within it (§8.5 "Below is set inclusion"), a trait taking
 * `Self` by default stands beside braces in an `or` (§8.5), and `any`'s trait arguments hold struct
 * types where a bare condition's hold shapes (§8.3).
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const { typeMismatch, unmetCondition } = checkerDiagnostics;

describe('a struct type bound settles on the struct type (§8.5)', () => {
  const bound = 'fn px<T: struct { x: Int, y: Int }>(p: T) -> Int: p.x';
  const inArray = 'fn pxs<T: struct { x: Int, y: Int }>(p: Array<T>) -> Int: 0';

  it.each([
    ['one declared struct', bound, 'px(Pixel{x: 1, y: 2})'],
    [
      'one beside the struct type, for one variable',
      'fn two<T: struct { x: Int, y: Int }>(a: T, b: T) -> Int: a.x',
      'two(Pixel{x: 1, y: 2}, struct { x: 1, y: 2 })',
    ],
    ['an array of them', inArray, 'pxs([Pixel{x: 1, y: 2}])'],
    [
      'an optional of one',
      'fn opt<T: struct { x: Int, y: Int }>(p: T?) -> Int: 0',
      'opt(Pixel{x: 1, y: 2})',
    ],
  ])('takes %s', (_, declaration, call) => {
    expect(codesOf(declaration, `fn main() -> Int:\n  ${call}\n  0`)).toEqual([]);
  });

  it.each([
    ['a struct with more fields', 'px(Point3{x: 1, y: 2, z: 3})'],
    ['a struct with a field of another type', 'px(Wrong{x: 1, y: "s"})'],
    ['a type that is no struct', 'px(1)'],
    ['the declared struct written as the argument', 'px<Pixel>(Pixel{x: 1, y: 2})'],
  ])('refuses %s', (_, call) => {
    const wrong = 'struct Wrong { x: Int, y: String }';
    expect(codesOf(wrong, bound, `fn main() -> Int:\n  ${call}\n  0`)).toEqual([
      unmetCondition.code,
    ]);
  });
});

describe('a trait taking Self by default beside braces, in an `or` (§8.5)', () => {
  it.each([
    'fn f<T: Comparable or { y: Int }>(t: T) -> Int: 0',
    'fn f<T: { y: Int } or Comparable>(t: T) -> Int: 0',
  ])('takes a call meeting either alternative: %s', (declaration) => {
    expect(codesOf(declaration, 'fn main() -> Int:\n  f(1)\n  f(Point{x: 1, y: 2})\n  0')).toEqual(
      [],
    );
  });

  it('refuses a call meeting neither', () => {
    expect(
      codesOf(
        'fn f<T: Comparable or { y: Int }>(t: T) -> Int: 0',
        'fn main() -> Int:\n  f(Label{title: "a"})\n  0',
      ),
    ).toEqual([unmetCondition.code]);
  });
});

describe('braces in a trait’s argument inside `any` are a struct type (§8.3)', () => {
  const holds = [
    'trait Hold<T> { fn get(self: Self) -> T }',
    'struct Exact { b: Int }',
    'struct Wide { b: Int, c: Int }',
    'fn get(self: Exact) -> Exact: self',
    'fn get(self: Wide) -> Wide: self',
  ].join('\n');

  it('takes a value whose trait is at the struct type, and only that', () => {
    const asAny = 'fn f(h: any(Hold<{ b: Int }>)) -> Int: 1';
    expect(codesOf(holds, asAny, 'fn main() -> Int: f(Exact{b: 1})')).toEqual([]);
    expect(codesOf(holds, asAny, 'fn main() -> Int: f(Wide{b: 1, c: 2})')).toEqual([
      typeMismatch.code,
    ]);
  });

  it('is a shape at a bound, which a wider struct meets', () => {
    expect(
      codesOf(
        holds,
        'fn f<T: Hold<{ b: Int }>>(h: T) -> Int: 1',
        'fn main() -> Int: f(Wide{b: 1, c: 2})',
      ),
    ).toEqual([]);
  });
});
