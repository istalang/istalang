/**
 * `==` and `!=` (§10.2, §15.2): two values compare when either fits the other's type, so a member's
 * value compares with its union, a literal's with its base, and two unions only when one holds the
 * other's members. Unrelated sides compare where one is a literal or `none` (proposal 21 Rule
 * 14.3), decided by their types where those say, run where they don't.
 */

import { describe, expect, it } from 'vitest';
import { decodeJson } from '../../../../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const { decidedCondition, operatorTypes } = checkerDiagnostics;

/** The codes reported for `comparison` between the parameters of a function generic over `T`. */
function comparing(comparison: string): readonly number[] {
  const parameters = [
    's: "draft" | "sent"',
    'name: String',
    'u: Int | String',
    'v: Int | Bool',
    'w: Int',
    'one: "a"',
    't: T',
    'n: Never',
  ].join(', ');
  return reported(`fn f<T>(${parameters}) -> Bool: ${comparison}`).codes;
}

describe('== with a union on a side', () => {
  it.each([
    ['s == name', []],
    ['name != s', []],
    ['u == 1', []],
    ['w == u', []],
    ['u == none', [decidedCondition.code]],
    ['u == true', [decidedCondition.code]],
    ['u == v', [operatorTypes.code]],
  ])('%s reports %j', (comparison, codes) => {
    expect(comparing(comparison)).toEqual(codes);
  });
});

describe('== between unrelated types', () => {
  it.each([
    ['t == 5', []],
    ['5 != t', []],
    ['t == none', []],
    ['t == "a"', []],
    ['t == one', []],
    ['w == "a"', [decidedCondition.code]],
    ['one == w', [decidedCondition.code]],
    ['n == 5', []],
    ['t == w', [operatorTypes.code]],
    ['name == w', [operatorTypes.code]],
    ['t == 1.5', [operatorTypes.code]],
  ])('%s reports %j', (comparison, codes) => {
    expect(comparing(comparison)).toEqual(codes);
  });

  it('runs where one side is a literal its types leave undecided, per instantiation', async () => {
    const source = [
      'struct Doc { n: Int }',
      'fn isFive<T>(t: T) -> Bool: t == 5',
      'fn isNone<T>(t: T) -> Bool: t == none',
      'live async fn main() -> Array<Bool>:',
      '  const missing: Int? = none',
      '  [isFive(5), isFive(6), isFive("x"), isFive(Doc{n: 5}), isNone(missing), isNone(1)]',
    ].join('\n');
    expect(reported(source).codes).toEqual([]);
    const state = await startToEnd(testRuntime(), compiledEncoded(source));
    const outcome = state.kind === 'finished' ? decodeJson(String(state.outcome)) : state;
    expect(outcome).toEqual([true, false, false, false, true, false]);
  });
});
