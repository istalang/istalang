/**
 * Rows of P22's "What changes in behaviour" that stand alone (phase 6c), judged from the spec and
 * not from the code that reads them: decision 34's `or`, trait arguments by variance both ways, and
 * a type `match` case a union of earlier ones covers.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const { alternativeOfOneType, notConforming, unreachableTypeCase } = checkerDiagnostics;

describe('`in` beside `or` (decision 34)', () => {
  const tagged = 'trait Tagged { fn tag(self: Self) -> String }';

  it('is valid where every distributed alternative keeps it', () => {
    expect(codesOf(tagged, 'fn f<S: in Status and (Named or Tagged)>(s: S) -> Int: 0')).toEqual([]);
    expect(
      codesOf(tagged, 'fn f<S: (in Status and Named) or (in Status and Tagged)>(s: S) -> Int: 0'),
    ).toEqual([]);
  });

  it('is refused where an alternative lacks it', () => {
    expect(codesOf(tagged, 'fn f<S: in Status or Named>(s: S) -> Int: 0')).toEqual([
      alternativeOfOneType.code,
    ]);
  });
});

describe('a trait bound’s argument follows the trait’s variance (Rule 3)', () => {
  const sink = ['trait Sink<T> { fn put(self: Self, t: T) -> Int }', 'struct S'];

  it('takes a taker of a wider type where the trait only takes its argument', () => {
    expect(
      codesOf(
        ...sink,
        'fn put(self: S, t: Int?) -> Int: 1',
        'fn f<T: Sink<Int>>(t: T) -> Int: 1',
        'fn g() -> Int: f(S)',
      ),
    ).toEqual([]);
  });

  it('refuses a taker of a narrower type', () => {
    expect(
      codesOf(
        ...sink,
        'fn put(self: S, t: Int) -> Int: 1',
        'fn f<T: Sink<Int?>>(t: T) -> Int: 1',
        'fn g() -> Int: f(S)',
      ),
    ).toEqual([notConforming.code]);
  });
});

describe('an unreachable type `match` case (Rule 7)', () => {
  it('is warned of when earlier cases together cover every type it matches', () => {
    const cases = ['case Int: 1', 'case String: 2', 'case Int | String: 3', 'case _: 4'];
    expect(codesOf(`type M<T> = match T:\n${cases.map((c) => `  ${c}`).join('\n')}`)).toEqual([
      unreachableTypeCase.code,
    ]);
  });
});
