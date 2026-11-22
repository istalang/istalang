/**
 * A literal held open in a tuple (§4.3, proposal 21 Rule 6): typed by what its value goes into, not
 * by how the tuple around it is written, beside a name, in a branch, through a type parameter, and
 * as choosing sees it (§6.3). B185's cases settle a literal before what decides it is known.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

describe('a literal held open in a tuple', () => {
  const pair = 'fn f(d: (Int, Int) - (0, 0)) -> Int: 0';
  const mixed = 'fn f(d: (Int | String, Int) - ((0 | ""), 0)) -> Int: 0';
  it.each([
    ['of another base at a position taking out several', mixed, 'f(("a", 0))', []],
    ['of a base at a position taking out several', mixed, 'f((1, 0))', []],
    ['taken out at a position taking out several', mixed, 'f(("", 0))', [5001]],
    [
      'branching between bases at a position taking out several',
      mixed,
      'f((if x > 0: 1 else: "b", 0))',
      [],
    ],
    ['branching to one taken out there', mixed, 'f((if x > 0: 1 else: "", 0))', [5001]],
    ['beside a name', pair, 'f((x, 2))', []],
    ['beside a name, the name second', pair, 'f((2, x))', []],
    ['in a branch', pair, 'f((1, if x > 0: 0 else: 2))', []],
    ['beside a name the difference takes out', pair, 'f((x, 0))', [5001]],
    [
      'into a difference over a type parameter',
      'fn f<T>(d: T - (0, 0)) -> Int: 0',
      'f((1, 2))',
      [],
    ],
    [
      'into a difference over a tuple holding one',
      'fn f<T>(d: (T, Int) - (0, 0)) -> Int: 0',
      'f((1, 2))',
      [],
    ],
    [
      'into a difference over a type parameter another argument gives',
      'fn f<T>(d: T - (0, 0), e: T) -> Int: 0',
      'f((1, 2), (3, 4))',
      [],
    ],
    [
      'taken out of a difference over a type parameter',
      'fn f<T>(d: T - (0, 0)) -> Int: 0',
      'f((0, 0))',
      [5001],
    ],
  ])('%s', (_case, declaration, call, codes) => {
    expect(codesOf(declaration, `fn main(x: Int) -> Int: ${call}`)).toEqual(codes);
  });

  it('in a branch of a declared value', () => {
    const body =
      'fn main(x: Int) -> Int:\n  const d: (Int, Int) - (0, 0) = (1, if x > 0: 0 else: 2)\n  0';
    expect(codesOf(body)).toEqual([]);
  });

  // §6.3: choosing sees a tuple's literals as it sees a scalar literal argument's, generic or not.
  const pairs = ['fn m(self: (Int, Int) - (0, 0))', 'fn m(self: (Int, Int))'];
  const genericPairs = ['fn m<T>(self: T - (0, 0))', 'fn m<T>(self: T)'];
  const genericScalars = ['fn m<T>(self: T - 0)', 'fn m<T>(self: T)'];
  const meets = ['fn m<T>(self: T & (Int, Int))', 'fn m<T>(self: T)'];
  const scalarMeets = ['fn m<T>(self: T & Int)', 'fn m<T>(self: T)'];
  it.each([
    [pairs, 'm((1, 2))', 'first'],
    [pairs, 'm((x, 2))', 'first'],
    [pairs, 'm((0, 0))', 'second'],
    [pairs, 'm((x, 0))', 'second'],
    [genericPairs, 'm((1, 2))', 'first'],
    [genericPairs, 'm((x, 2))', 'first'],
    [genericPairs, 'm((0, 0))', 'second'],
    [genericScalars, 'm(1)', 'first'],
    [genericScalars, 'm(0)', 'second'],
    [meets, 'm((1, 2))', 'first'],
    [meets, 'm((x, 2))', 'first'],
    [meets, 'm((x, x))', 'first'],
    [scalarMeets, 'm(1)', 'first'],
  ])('beside %j, chooses %s by its literals', async ([first, second], call, chosen) => {
    const declarations = [
      `${first} -> String: "first"`,
      `${second} -> String: "second"`,
      `fn pick(x: Int) -> String: ${call}`,
    ].join('\n');
    expect(await mainGives('String', 'pick(5)', declarations)).toBe(chosen);
  });

  // §8.1: the value keeps its literals for the difference to test; the type argument inferred from
  // it takes their bases, so an invariant position or the result holds no literal.
  const pairKeep = 'fn keep<T>(x: T - (0, 0)) -> Map<T, Int>: [:]';
  const pairResult = 'fn keep<T>(x: T - (0, 0)) -> T: x';
  it.each([
    [pairKeep, 'Map<(Int, Int), Int>', 'keep((1, 2))'],
    [pairKeep, 'Map<(Int, Int), Int>', 'keep((x, 2))'],
    ['fn keep<T>(x: T - 0) -> Map<T, Int>: [:]', 'Map<Int, Int>', 'keep(1)'],
    [pairResult, 'Map<(Int, Int), Int>', '[keep((1, 2)): 1]'],
    ['fn keep<T>(x: T - 0) -> T: x', 'Map<Int, Int>', '[keep(1): 1]'],
    [
      'fn keep<T>(a: T, k: fn(T) -> Int) -> Map<T, Int>: [:]\nfn nz(n: Int - 0) -> Int: 0',
      'Map<Int - 0, Int>',
      'keep(1, nz)',
    ],
  ])('infers %s into a %s from %s by its literals’ bases', (declaration, map, call) => {
    const takes = `fn takes(m: ${map}) -> Int: 0`;
    const body = `fn main(x: Int) -> Int:\n  const k = ${call}\n  takes(k)`;
    expect(codesOf(declaration, takes, body)).toEqual([]);
  });

  // §8.1: only the written literal's position widens; a declared type beside it keeps its own.
  it.each([
    ['"a"', '"a"', '(1, k)', 'r.1'],
    ['Status', 'Status', '(1, k)', 'r.1'],
    ['Status?', 'Status?', '(1, k)', 'r.1'],
    ['sendable fn(Int) -> Int', 'sendable fn(Int) -> Int', '(1, k)', 'r.1'],
    ['Status', 'Status', '(if c: 1 else: 2, k)', 'r.1'],
    ['Status', 'Array<(Int, Status)>', '[(1, k)]', 'r'],
  ])('keeps a %s beside a written literal as %s', (declared, read, given, part) => {
    const body = [
      'type Status = "a" | "b"',
      'fn id<T>(x: T) -> T: x',
      `fn main(c: Bool, k: ${declared}) -> Int:`,
      `  const r = id(${given})`,
      `  const s: ${read} = ${part}`,
      '  0',
    ].join('\n');
    expect(codesOf(body)).toEqual([]);
  });

  // B185: a literal a later conversion decides settles to its base first.
  it.fails.each([
    ['fn only<T>(x: T - 0, y: T) -> Int: 0', 'only((1,), 2)'],
    ['fn f(d: ((Int,), Int) - ((0,), 0)) -> Int: 0', 'f((1, 2))'],
  ])('takes %s as %s (B185)', (declaration, call) => {
    expect(codesOf(declaration, `fn main() -> Int: ${call}`)).toEqual([]);
  });
});
