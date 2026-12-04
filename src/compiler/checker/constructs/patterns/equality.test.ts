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
    'z: None',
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
    ['w == z', [decidedCondition.code]],
    ['z != t', []],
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
    expect(await runSource(source)).toEqual([true, false, false, false, true, false]);
  });

  it('fits the literal into each instantiation, through a union, an any, a literal type and nesting', async () => {
    const source = [
      'struct Box<T> { v: T }',
      'fn isFive<T>(t: T) -> Bool: t == 5',
      'fn outer<T>(t: T) -> Bool: isFive(t)',
      'fn notA<T>(t: T) -> Bool: "a" != t',
      'fn boxed<T>(b: Box<T>) -> Bool: b.v == 5',
      'fn anyFive<T>(xs: Array<T>) -> Bool:',
      '  for x in xs:',
      '    if x == 5: return true',
      '  false',
      'live async fn main() -> Array<Bool>:',
      '  const u: Int | String = 5',
      '  const s: any(Stringable) = 5',
      '  const k: 5 = 5',
      '  const m: Int? = 5',
      '  const f: Float = 5.0',
      '  const a: "a" | "b" = "a"',
      '  [isFive(u), isFive(s), isFive(k), outer(m), outer(none), isFive(f), notA(a), notA(u),',
      '    boxed(Box{v: 5}), boxed(Box{v: "5"}), anyFive([none, 5]), anyFive(["x"])]',
    ].join('\n');
    expect(reported(source).codes).toEqual([]);
    expect(await runSource(source)).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
      false,
      true,
      true,
      false,
      true,
      false,
    ]);
  });

  it('runs a comparison its types decide as decided, the example of Rule 14.3', async () => {
    const source = [
      'fn cmp(u: Int | String, w: Int) -> Array<Bool>:',
      '  [u == true, u != true, w == "a", none == w, w != none]',
      'live async fn main() -> Array<Bool>: cmp(5, 3)',
    ].join('\n');
    expect(reported(source).codes).toEqual(new Array(5).fill(decidedCondition.code));
    expect(await runSource(source)).toEqual([false, true, false, false, true]);
  });
});

describe('== between unrelated types in a chain (§10.2: each link checked as written alone)', () => {
  it.each([
    ['t == 5 == w', []],
    // The first link narrows `t` to `5` (proposal 22 decision 37), deciding the second.
    ['5 == t == 5', [decidedCondition.code]],
    ['w == 5 == t', []],
    ['name == "a" == w', [decidedCondition.code]],
    ['w == none == name', [decidedCondition.code, decidedCondition.code]],
    ['t == w == 5', [operatorTypes.code]],
  ])('%s reports %j', (comparison, codes) => {
    expect(comparing(comparison)).toEqual(codes);
  });

  it('runs each link per instantiation, a literal read in two links included', async () => {
    const source = [
      'fn five<T>(t: T, w: Int) -> Bool: t == 5 == w',
      'fn minus<T>(t: T, w: Int) -> Bool: t == -5 == w',
      'fn empty<T, U>(t: T, u: U) -> Bool: t == none == u',
      'fn mixed<T>(t: T, u: Int | String) -> Bool: u == 5 == t',
      'live async fn main() -> Array<Bool>:',
      '  const n: Int? = none',
      '  [five(5, 5), five(5, 6), five("x", 5), minus(-5, -5), minus(5, -5), empty(n, n),',
      '    empty(n, 1), mixed(5, 5), mixed("5", 5)]',
    ].join('\n');
    expect(reported(source).codes).toEqual([]);
    expect(await runSource(source)).toEqual([
      true,
      false,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
    ]);
  });
});

/** What `source`'s `main` gives, run as a live program. */
async function runSource(source: string): Promise<unknown> {
  const state = await startToEnd(testRuntime(), compiledEncoded(source));
  return state.kind === 'finished' ? decodeJson(String(state.outcome)) : state;
}
