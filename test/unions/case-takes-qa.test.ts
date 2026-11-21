/**
 * What a case takes, the rows phase C's contract states but its own tests leave open (type-consumers
 * QA): a type test a generic subject can't decide, and a downcast with the same inner test, are
 * tests, not guards, so a repeat is warned of; ranges and comparisons still act as guards (§11.3),
 * however a case's take is read; an `any` type stays an open set.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { codesOf } from '../written-types.test-kit.ts';

const { nonExhaustiveMatch, unreachableCase } = checkerDiagnostics;

/** A trait, and a struct, `Int` and `String` meeting it. */
const shows = [
  'trait Shows:',
  '  fn show(self: Self) -> String',
  'struct P { x: Int }',
  'fn show(self: P) -> String: "p"',
  'fn show(self: Int) -> String: "i"',
  'fn show(self: String) -> String: "s"',
];

describe('what a case takes, by its contract', () => {
  it('warns of a type test on a generic subject an earlier case made, not of another', () => {
    const generic = ['fn f<T>(x: T) -> Int:', '  match x:', '    case Int: 1'];
    expect(codesOf(...generic, '    case Int: 2', '    case _: 3')).toEqual([unreachableCase.code]);
    expect(codesOf(...generic, '    case String: 2', '    case _: 3')).toEqual([]);
  });

  it('warns of a downcast whose inner test an earlier one made whole', () => {
    expect(
      codesOf(
        ...shows,
        'fn f(v: any(Shows)) -> Int:',
        '  match v:',
        '    case P{x == 0}: 0',
        '    case P{x == 0}: 1',
        '    case _: 2',
      ),
    ).toEqual([unreachableCase.code]);
  });

  it('keeps an alternative of downcasts reachable while one of them is not taken', () => {
    expect(
      codesOf(
        ...shows,
        'fn f(x: any(Shows)) -> Int:',
        '  match x:',
        '    case Int: 1',
        '    case Int | String: 2',
        '    case _: 3',
      ),
    ).toEqual([]);
  });

  it('covers an `any` type only with a case taking anything', () => {
    expect(
      codesOf(
        ...shows,
        'fn f(x: any(Shows)) -> Int:',
        '  match x:',
        '    case Int: 1',
        '    case P: 2',
      ),
    ).toEqual([nonExhaustiveMatch.code]);
  });

  it('reads ranges and comparisons as guards (§11.3)', () => {
    const int = ['fn f(x: Int) -> Int:', '  match x:', '    case 1..3: 1'];
    expect(codesOf(...int)).toEqual([nonExhaustiveMatch.code]);
    expect(codesOf(...int, '    case 1..3: 2', '    case _: 3')).toEqual([]);
    const s = ['struct S { a: Int }', 'const c = 3', 'fn f(x: S) -> Int:', '  match x:'];
    expect(codesOf(...s, '    case S{a == c}: 1')).toEqual([nonExhaustiveMatch.code]);
    expect(codesOf(...s, '    case S{a > 0}: 1')).toEqual([nonExhaustiveMatch.code]);
  });
});
