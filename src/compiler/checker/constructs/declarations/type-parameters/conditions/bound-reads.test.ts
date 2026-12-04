/**
 * A body reads a value through its declared bounds (proposal 22 Rules 3–5, Q205): a value of a
 * parameter `within` a type is a value of that type, another parameter included, and a field read
 * through an entry is a value of the entry's bound, so `upcast`'s `t` is a `U` and `get`'s
 * `s.value` a `V`. Each instantiation decides how the value goes there, so the program runs alike
 * for an exact type and for one converted into its bound. A `let` of an entry's opaque type is
 * decided by its uses (decision 27).
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../../stdlib/prelude/prelude.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const { localUses } = checkerDiagnostics;

const reads = [
  'fn upcast<U, T: U>(t: T) -> U: t',
  'fn widened<T: Int?>(t: T) -> Int?: t',
  'fn boxed<V, T: Box<V>>(t: T) -> Box<V>: t',
  'fn items<V, T: Array<V>>(t: T) -> Array<V?>: t',
  'fn get<V, S: { value: V }>(s: S) -> V: s.value',
  'fn following<U, T: { next: U? }>(t: T) -> U?: t.next',
  'struct Item { value: Int }',
  'struct Chain { next: Chain?, n: Int }',
];

describe('a value of a parameter', () => {
  it.each([
    'fn upcast<U, T: U>(t: T) -> U: t',
    'fn upcast<U, T within U>(t: T) -> U?: t',
    'fn widened<T: Int?>(t: T) -> Int?: t',
    'fn boxed<V, T: Box<V>>(t: T) -> Box<V>: t',
    'fn kept<U, T: U>(t: T) -> U:\n  const u: U = t\n  u',
  ])('is a value of the type it is within: %s', (declaration) => {
    expect(codesOf(declaration)).toEqual([]);
  });

  it('is no value of a type it isn’t within', () => {
    expect(codesOf('fn upcast<U, T>(t: T) -> U: t')).not.toEqual([]);
    expect(codesOf('fn narrowed<T: Int?>(t: T) -> Int: t')).not.toEqual([]);
  });
});

describe('a field read through an entry', () => {
  it.each([
    'fn get<V, S: { value: V }>(s: S) -> V: s.value',
    'fn following<U, T: { next: U? }>(t: T) -> U?: t.next',
    'fn h<S: { next: S? }>(s: S) -> S?: s.next',
  ])('is a value of the entry’s bound: %s', (declaration) => {
    expect(codesOf(declaration)).toEqual([]);
  });

  it('is so through a shape naming its subject', () => {
    expect(codesOf('shape List { next: Self? }', 'fn h<S: List>(s: S) -> S?: s.next')).toEqual([]);
  });
});

describe('a `let` of an entry’s opaque type (decision 27)', () => {
  it.each([
    [
      'takes the bound once a value of it is assigned',
      'fn f<S: { price: Int }>(s: &S) -> Int:\n  let p = s.price\n  p = p + 1\n  p',
    ],
    [
      'stays the entry’s type through a swap',
      'fn f<S: { a: Int }>(s: &S, t: &S) -> Int:\n  let tmp = s.a\n  s.a = t.a\n  t.a = tmp\n  tmp = s.a\n  0',
    ],
    [
      'stays the entry’s type written into its place',
      'fn f<S: { title: String }>(s: &S, t: S) -> Int:\n  let x = t.title\n  s.title = x\n  x = t.title\n  0',
    ],
    [
      'of a type parameter never widens',
      'fn f<T>(xs: Array<T>) -> T:\n  let best = xs[0]\n  best = xs[1]\n  best',
    ],
  ])('%s', (_rule, program) => {
    expect(codesOf(program)).toEqual([]);
  });

  it('is an error both widened and written back into the entry’s place', () => {
    expect(
      codesOf(
        'fn f<S: { price: Int }>(s: &S) -> Int:\n  let p = s.price\n  p = p + 1\n  s.price = p\n  0',
      ),
    ).toEqual([localUses.code]);
  });
});

describe('a program reading values through bounds', () => {
  it('runs alike for a type exact and one converted into its bound', async () => {
    const body =
      '`${upcast<Int?, Int>(1)} ${widened(2)} ${widened(none)} ${get<Int, Item>(Item{value: 3})}' +
      ' ${following<Chain, Chain>(Chain{next: Chain{next: none, n: 5}, n: 4})?.n}' +
      ' ${items<Int, Array<Int>>([1, 2])[1]}`';
    expect(
      await mainGives('String', body, ['struct Box<T> { v: T }', ...reads].join('\n')),
    ).toEqual('1 2 none 3 5 2');
  });
});
