/**
 * A type parameter heading a case (§11.3), on the subjects its instantiation decides beyond a
 * `T | Int`: an `any` value, whose value inside is tested for the type the instantiation gives `T`;
 * another parameter's value, as their meet; a `T?`, whose `none` case stays unwarned though `T`
 * may hold `none`, the union collapsing as it does for `T | Int`.
 */

import { describe, expect, it } from 'vitest';
import { codesOf, joinedCalls, runMain } from '../written-types.test-kit.ts';

const declarations = [
  'trait Shows:',
  '  fn show(self: Self) -> String',
  'struct P { x: Int }',
  'fn show(self: P) -> String: "p"',
  'fn show(self: Int) -> String: "i"',
  'fn inside<T>(v: any(Shows)) -> Int:',
  '  match v:',
  '    case T: 1',
  '    case _: 2',
  'fn met<T, U>(x: U) -> Int:',
  '  match x:',
  '    case T: 1',
  '    case _: 2',
  'fn maybe<T>(x: T?) -> Int:',
  '  match x:',
  '    case T: 1',
  '    case none: 2',
];

describe('a type parameter heading a case', () => {
  it('tests each subject for the type its instantiation gives the parameter', async () => {
    expect(codesOf(...declarations)).toEqual([]);
    const calls = [
      'inside<Int>(1)',
      'inside<P>(1)',
      'inside<P>(P{x: 1})',
      'inside<any(Shows)>(1)',
      'met<Int, Int>(1)',
      'met<String, Int>(1)',
      'met<Int, Int | String>("a")',
      'maybe<Int>(none)',
      'maybe<Int>(1)',
      'maybe<Int?>(none)',
    ];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('1|2|1|1|1|2|2|2|1|1');
  });
});
