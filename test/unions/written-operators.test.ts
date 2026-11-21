/**
 * Proposal 21's written operators (phase 3b, Rule 6): a meet and a difference written in a type
 * check and run end to end, a difference laid out as its left side, and an `any` type met from two
 * holding one trait twice read through each.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

describe('a difference (Rule 6)', () => {
  const retryable = 'fn retryable(code: Int - 0) -> Bool: code >= 500';

  it('takes what its left side holds but its right side', async () => {
    expect(await mainGives('Bool', 'retryable(503)', retryable)).toBe(true);
    expect(codesOf(retryable, 'fn f(n: Int) -> Bool: retryable(n)')).not.toEqual([]);
  });

  it('reads a value through its left side', async () => {
    const declaration = 'fn describe(x: any(Stringable) - Int) -> String: x.toString()';
    expect(await mainGives('String', 'describe("a") + describe(true)', declaration)).toBe('atrue');
  });

  it('lays out a field and a payload as its left side', async () => {
    const declarations = [
      'struct Failure { code: Int - 0 }',
      'enum Outcome:',
      '  Failed(code: Int - 0)',
      '  Done',
      'fn codeOf(o: Outcome) -> Int:',
      '  match o:',
      '    case Failed(code): code',
      '    case Done: 0',
    ].join('\n');
    expect(
      await mainGives(
        'Int',
        'Failure{code: 7}.code + codeOf(Outcome.Failed(code: 5))',
        declarations,
      ),
    ).toBe(12);
  });

  it('agrees on its layout in a generic body and at the instance (T - None at Int?)', async () => {
    const declarations = [
      'fn present<T>(x: T - None) -> T: x',
      'fn kept<T>(x: T - None) -> T - None: x',
    ].join('\n');
    expect(await mainGives('Int', '(present<Int?>(5) ?? 0) + kept<Int?>(2)', declarations)).toBe(7);
  });
});

describe('a meet (Rule 6)', () => {
  it('of two function types is their greatest lower bound', async () => {
    const declarations = [
      'fn apply(f: (fn(Int) -> Int?) & (fn(String) -> Int)) -> Int: f(1) + f("a")',
      'fn either(v: Int | String) -> Int:',
      '  match v:',
      '    case Int as n: n',
      '    case String: 10',
    ].join('\n');
    expect(await mainGives('Int', 'apply(either)', declarations)).toBe(11);
  });

  it("of a bare any and a type parameter has both sides' guarantees", async () => {
    const declarations = [
      'fn shown<T>(x: any Stringable & T) -> String: x.toString()',
      'fn kept<T>(x: any Stringable & T) -> T: x',
    ].join('\n');
    const body = 'shown<Int>(5) + shown<Bool>(true) + kept<String>("s")';
    expect(await mainGives('String', body, declarations)).toBe('5trues');
  });

  it("of two instantiations of one trait reads each one's field through it (B140)", async () => {
    const declarations = [
      'trait Takes<T> { take: fn(T) -> Int }',
      'struct Either { take: fn(Int | String) -> Int }',
      'fn pick(v: Int | String) -> Int:',
      '  match v:',
      '    case Int: 1',
      '    case String: 2',
      'fn takesString<T is Takes<String>>(x: T) -> Int: x.take("s")',
      'fn takesInt<T is Takes<Int>>(x: T) -> Int: x.take(0)',
    ].join('\n');
    const body = [
      'const both: any(Takes<Int>) & any(Takes<String>) = Either{take: pick}',
      'takesString(both) * 10 + takesInt(both)',
    ].join('\n');
    expect(await mainGives('Int', body, declarations)).toBe(21);
  });
});
