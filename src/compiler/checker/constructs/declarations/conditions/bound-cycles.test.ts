/**
 * Type parameters bounded within each other (§8.1): a bound naming a parameter whose own bound
 * leads back to it is reported once at each binder of the cycle, and reads as the error type.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { codesOf, spansOf } from './conditions.test-kit.ts';

describe('a bound within itself', () => {
  it.each([
    ['itself', 'fn label<T: T>(s: T) -> String: s', ['T']],
    ['one another', 'fn k<A: B, B: A>(a: A) -> B: a', ['A', 'B']],
    ['an option of one another', 'fn g<A: B?, B: A?>(a: A) -> Int: 0', ['A', 'B']],
    [
      'one another, beside an overload',
      'fn f<T: U, U: T>(t: T, u: U) -> Int: 0\nfn f(t: Int) -> Int: 1',
      ['T', 'U'],
    ],
  ])('is reported at each binder of the cycle: %s', (_, program, binders) => {
    expect(codesOf(program)).toEqual([checkerDiagnostics.boundCycle.code]);
    expect(spansOf(program)).toEqual(binders);
  });

  it('is no cycle where the bounds only chain', () => {
    expect(codesOf('fn h<A: B, B: Int?>(a: A) -> Int: 0')).toEqual([]);
  });

  it.each([
    'fn f<T: Comparable or None>(t: T) -> Int: 0',
    'fn f<T: Int or Comparable>(t: T) -> Int: 0',
    'fn f<T: Comparable | None>(t: T) -> Int: 0',
    'type K<T> = match T:\n  case Box<Int> or Comparable: Int\n  case _: String',
  ])('is no cycle where a trait’s default reads its subject: %s', (program) => {
    expect(codesOf(program)).toEqual([]);
  });
});

describe('a bound within itself, wherever its binder is declared', () => {
  it.each([
    ['a struct', 'struct S<A: B, B: A> { a: A }', ['A', 'B']],
    ['a type alias', 'type X<A: B, B: A> = A', ['A', 'B']],
    ['a trait’s function', 'trait Tr { fn m<A: B, B: A>(self: Self, a: A) -> Int }', ['A', 'B']],
    ['a cycle of three', 'fn f<A: B, B: C, C: A>(a: A) -> Int: 0', ['A', 'B', 'C']],
    ['a bound met with a trait', 'fn f<A: B and Named, B: A>(a: A) -> Int: 0', ['A', 'B']],
    ['an explicit `within`', 'fn f<A within B, B within A>(a: A) -> Int: 0', ['A', 'B']],
    ['a union with itself', 'fn f<T: T | Int>(t: T) -> Int: 0', ['T']],
  ])('is reported at each binder of the cycle: %s', (_, program, binders) => {
    expect(codesOf(program)).toEqual([checkerDiagnostics.boundCycle.code]);
    expect(spansOf(program)).toEqual(binders);
  });

  it.each([
    'fn f<T: Comparable<T>>(t: T) -> Int: 0',
    'fn f<T: Iterable<T>>(t: T) -> Int: 0',
    'fn f<A: extends Named, B: A>(a: B) -> Int: 0',
  ])('is no cycle where a bound only names a parameter as an argument: %s', (program) => {
    expect(codesOf(program)).toEqual([]);
  });
});
