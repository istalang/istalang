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

/** Reads through a parameter's bound, each checked alone and run below. */
const parameterReads = [
  'fn upcast<U, T: U>(t: T) -> U: t',
  'fn widened<T: Int?>(t: T) -> Int?: t',
  'fn boxed<V, T: Box<V>>(t: T) -> Box<V>: t',
  'fn items<V, T: Array<V>>(t: T) -> Array<V?>: t',
  'fn chained<U, V: U, T: V>(t: T) -> U: t',
];

/** Reads through an entry's bound, each checked alone and run below. */
const entryReads = [
  'fn get<V, S: { value: V }>(s: S) -> V: s.value',
  'fn following<U, T: { next: U? }>(t: T) -> U?: t.next',
  'fn getOpt<S: { value: Int? }>(s: S) -> Int?: s.value',
];

describe('a value of a parameter', () => {
  it.each([
    ...parameterReads,
    'fn upcast<U, T within U>(t: T) -> U?: t',
    'fn kept<U, T: U>(t: T) -> U:\n  const u: U = t\n  u',
  ])('is a value of the type it is within: %s', (declaration) => {
    expect(codesOf(declaration)).toEqual([]);
  });

  it('is no value of a type it isn’t within', () => {
    expect(codesOf('fn upcast<U, T>(t: T) -> U: t')).not.toEqual([]);
    expect(codesOf('fn narrowed<T: Int?>(t: T) -> Int: t')).not.toEqual([]);
    expect(codesOf('fn reversed<U, T: U>(u: U) -> T: u')).not.toEqual([]);
  });
});

describe('a value of an associated type', () => {
  it.each(['type Item: Int?', 'type Item within Int?'])(
    'is a value of the type its requirement bounds it by: %s',
    (requirement) => {
      const trait = `trait HasItem:\n  ${requirement}\n  fn item(self: Self) -> Self.Item`;
      expect(codesOf(trait, 'fn f<T: HasItem>(t: T) -> Int?: t.item()')).toEqual([]);
    },
  );
});

describe('a field read through an entry', () => {
  it.each([...entryReads, 'fn h<S: { next: S? }>(s: S) -> S?: s.next'])(
    'is a value of the entry’s bound: %s',
    (declaration) => {
      expect(codesOf(declaration)).toEqual([]);
    },
  );

  it.each([
    'fn a<S: { v: within Int? }>(s: S) -> Int?: s.v',
    'fn a<S: { v: exactly Int }>(s: S) -> Int: s.v',
    'fn a<S: { v: in Status }>(s: S) -> Status: s.v',
    'fn a<S: { v: Named }>(s: S) -> String: s.v.name()',
    'fn a<S: { l: { n: Int } }>(s: S) -> Int: s.l.n',
  ])('is so under every keyword of the entry: %s', (declaration) => {
    expect(codesOf(declaration)).toEqual([]);
  });

  it('is no value of a type its bound isn’t within', () => {
    expect(codesOf('fn a<S: { v: Int }>(s: S) -> String: s.v')).not.toEqual([]);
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

  // Decision 27: assigning `p + 1` makes `p` the bound's `Int` wherever it stands; a first
  // assignment inside a loop gives 5310 (an assignment before the loop, or in an `if`, doesn't).
  it.fails('takes the bound from an assignment inside a loop', () => {
    for (const loop of ['for i in 0..3:', 'while p < 10:']) {
      expect(
        codesOf(
          'fn f<S: { price: Int }>(s: S) -> Int:\n  let p = s.price',
          `  ${loop}\n    p = p + 1\n  p`,
        ),
      ).toEqual([]);
    }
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
  const declarations = [
    'struct Box<T> { v: T }',
    'struct Item { value: Int }',
    'struct Opt { value: Int? }',
    'struct Chain { next: Chain?, n: Int }',
    ...parameterReads,
    ...entryReads,
  ].join('\n');

  it.each([
    [
      '`${upcast<Int?, Int>(1)} ${widened(2)} ${widened(none)} ${items<Int, Array<Int>>([1, 2])[1]}`',
      '1 2 none 2',
    ],
    ['`${chained<Int?, Int?, Int>(4)} ${chained<Int?, Int?, Int?>(none)}`', '4 none'],
    [
      '`${get<Int, Item>(Item{value: 3})} ${following<Chain, Chain>(Chain{next: Chain{next: none, n: 5}, n: 4})?.n}`',
      '3 5',
    ],
    [
      '`${getOpt(Item{value: 3})} ${getOpt(Opt{value: none})} ${getOpt(Opt{value: 9})}`',
      '3 none 9',
    ],
  ])('runs alike for a type exact and one converted into its bound: %s', async (body, printed) => {
    expect(await mainGives('String', body, declarations)).toEqual(printed);
  });
});
