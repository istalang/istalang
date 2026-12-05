/**
 * Proposal 22, Rule 3 (§8.5): `T: any(C)` is hinted toward `T: C` only where nothing tells them
 * apart, a call giving `T` one argument's type, for traits alone.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { checkedAfterStd, diagnosedAt } from '../../../../compile.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { traitsForAny } = checkerDiagnostics;

const traits = [
  'trait Shown { fn shown(self: Self) -> String }',
  'trait Sized { fn size(self: Self) -> Int }',
  'struct Point { x: Int, y: Int }',
].join('\n');

/** The hints `fn` reports, as the text of their spans. */
function hinted(fn: string): readonly string[] {
  const { codes, spanTexts } = reported(`${traits}\n${fn}\n`);
  return spanTexts.filter((_, index) => codes[index] === traitsForAny.code);
}

describe('a hint toward `T: C` for `T: any(C)`', () => {
  it('where `T` is the whole type of one parameter', () => {
    expect(hinted('fn f<T: any(Shown)>(t: T) -> String: t.shown()')).toEqual(['any(Shown)']);
    expect(hinted('fn f<T: any(Shown & Sized)>(t: T, n: Int) -> T: t')).toEqual([
      'any(Shown & Sized)',
    ]);
    expect(hinted('fn f<T within any(Shown)>(t: T) -> Int: 0')).toEqual(['within any(Shown)']);
  });

  it('nowhere a call may give `T` several types, which `any` joins', () => {
    expect(hinted('fn f<T: any(Shown)>(a: T, b: T) -> Int: 0')).toEqual([]);
    expect(hinted('fn f<T: any(Shown)>(xs: Array<T>) -> Int: 0')).toEqual([]);
    expect(hinted('fn f<T: any(Shown)>(t: T, o: T?) -> Int: 0')).toEqual([]);
    expect(hinted('fn f<T: any(Shown)>(...ts: T) -> Int: 0')).toEqual([]);
    expect(hinted('fn f<T: any(Shown), U: T>(t: T, u: U) -> Int: 0')).toEqual([]);
  });

  it('nowhere `any` is of a shape or struct type, or the condition asks more', () => {
    expect(hinted('fn f<T: any({ x: Int })>(t: T) -> Int: 0')).toEqual([]);
    expect(hinted('fn f<T: any(Point)>(t: T) -> Int: 0')).toEqual([]);
    expect(hinted('fn f<T: any(Shown) or Int>(t: T) -> Int: 0')).toEqual([]);
    expect(hinted('fn f<T: Shown>(t: T) -> Int: 0')).toEqual([]);
  });

  it('names the traits the hint suggests', () => {
    const program = stdProgramOf({
      'main.ista': `${traits}\nfn f<T: any(Shown & Sized)>(t: T) -> Int: 0\n`,
    });
    checkedAfterStd(program);
    const { diagnostics } = diagnosedAt(program, 'main.ista');
    expect(diagnostics.map((each) => traitsForAny.argumentsOf(each))).toEqual([
      ['T', 'any(Shown & Sized)', 'Shown & Sized'],
    ]);
  });
});
