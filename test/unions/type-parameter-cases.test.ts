/**
 * A type parameter heading a case (§11.3), naming the type each instantiation gives it: on a
 * `T | Int` it selects the `T` member, a case it overlaps at some instantiation staying unwarned
 * (§11.4); on an `any` value it tests the value inside for that type; on another parameter's value
 * or a concrete one, their meet; on a `T?`, whose `none` case stays unwarned though `T` may hold
 * `none`, the union collapsing as it does for `T | Int`.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import {
  codesOf,
  completionNamesAt,
  hoverCodeAt,
  joinedCalls,
  runMain,
} from '../written-types.test-kit.ts';

const declarations = [
  'trait Shows:',
  '  fn show(self: Self) -> String',
  'struct P { x: Int }',
  'fn show(self: P) -> String: "p"',
  'fn show(self: Int) -> String: "i"',
  'fn first<T>(x: T | Int) -> Int:',
  '  match x:',
  '    case T: 1',
  '    case Int: 2',
  'fn last<T>(x: T | Int) -> Int:',
  '  match x:',
  '    case Int: 2',
  '    case T: 1',
  'fn inside<T>(v: any(Shows)) -> Int:',
  '  match v:',
  '    case T: 1',
  '    case _: 2',
  'fn met<T, U>(x: U) -> Int:',
  '  match x:',
  '    case T: 1',
  '    case _: 2',
  'fn tested<T>(x: Int) -> Bool: x is T',
  'fn maybe<T>(x: T?) -> Int:',
  '  match x:',
  '    case T: 1',
  '    case none: 2',
];

describe('a type parameter heading a case', () => {
  it('tests each subject for the type its instantiation gives the parameter', async () => {
    expect(codesOf(...declarations)).toEqual([]);
    const calls = [
      'first<Int>(3)',
      'first<String>("a")',
      'first<String>(3)',
      'last<Int>(3)',
      'last<String>("a")',
      'inside<Int>(1)',
      'inside<P>(1)',
      'inside<String>(1)',
      'inside<P>(P{x: 1})',
      'inside<any(Shows)>(1)',
      'met<Int, Int>(1)',
      'met<String, Int>(1)',
      'met<Int, Int | String>("a")',
      'tested<Int>(3)',
      'tested<String>(3)',
      'maybe<Int>(none)',
      'maybe<Int>(1)',
      'maybe<Int?>(none)',
    ];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe(
      '1|1|2|2|1|1|2|2|1|1|1|2|2|true|false|2|1|1',
    );
  });

  it('covers only its own values, taking none apart', () => {
    const { nonExhaustiveMatch, notStructValue } = checkerDiagnostics;
    expect(codesOf('fn f<T>(x: Int) -> Int:', '  match x:', '    case T: 1')).toEqual([
      nonExhaustiveMatch.code,
    ]);
    expect(
      codesOf('fn f<T>(x: T | Int) -> Int:', '  match x:', '    case T{a}: 1', '    case _: 2'),
    ).toEqual([notStructValue.code]);
  });

  it('is taken out by a difference as a pattern tests it (§4.2)', async () => {
    const taken = [
      'fn rest<T>(x: (T | Int) - T) -> Int:',
      '  match x:',
      '    case Int as i: i',
      'fn other<T>(x: Int - T) -> Int: 1',
    ];
    expect(codesOf(...taken)).toEqual([]);
    expect(hoverCodeAt('fn f<T>(‸x: (T | Int) - T) -> Int: 0')).toEqual(['(variable) x: Int - T']);
    expect(
      await runMain('String', joinedCalls(['rest<String>(3)', 'other<String>(2)']), taken),
    ).toBe('3|1');
  });

  it('is offered where a case names a type', () => {
    expect(completionNamesAt('fn f<T>(x: T | Int) -> Int:', '  match x:', '    case ‸')).toContain(
      'T',
    );
  });
});
