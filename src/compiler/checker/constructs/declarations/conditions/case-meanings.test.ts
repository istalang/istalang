/**
 * What a type `match` case means after the flip (proposal 22, Rule 7 and the behaviour table):
 * `case { … }:` the open test, `case struct { … }:` inclusion in that anonymous struct type,
 * `case exactly { … }:` identity, a bare type or trait read by Rule 3, `case {}:` every struct.
 * Each case reduces a use and holds what a value of its result is assigned: a wrong reduction is
 * the one 5001 a mismatched assignment reports, so each row names the type it must reduce to.
 */

import { describe, expect, it } from 'vitest';
import { codesOf } from './conditions.test-kit.ts';

const mismatch = 5001;
const removedIs = 2400;

/** Codes for `use` (a `const` line) over `type M<T> = match T:` with `cases` ahead of `case _: String`. */
function reduces(cases: string, use: string): readonly number[] {
  return codesOf(
    `type M<T> = match T:\n${cases}\n  case _: String`,
    `struct Tagged { tag: String }\nfn main() -> Int:\n  ${use}\n  0`,
  );
}

describe('a case reads as Rule 3 and Rule 7 say, no more as its old spelling', () => {
  it.each([
    ['an open struct test', '  case { id: Int }: Int', 'M<struct { id: Int, k: Int }> = 1'],
    ['an open test of a declared struct', '  case { x: Int }: Int', 'M<Point3> = 1'],
    ['an exact struct', '  case exactly { id: Int }: Int', 'M<struct { id: Int }> = 1'],
    [
      'inclusion in an anonymous struct',
      '  case struct { id: Int }: Int',
      'M<struct { id: Int }> = 1',
    ],
    ['every struct', '  case {}: Int', 'M<Point> = 1'],
    ['a trait', '  case Comparable: Int', 'M<Int> = 1'],
    ['a type, by its argument’s variance', '  case Box<String>: Int', 'M<Box<"a">> = 1'],
    ['the members of an optional', '  case Int?: Int', 'M<Int | String | None> = 1'],
    ['one member of a union, bound', '  case Box<infer V in Status>: Int', 'M<Box<"draft">> = 1'],
  ])('matches %s', (_, cases, use) => {
    expect(reduces(cases, `const a: ${use}`)).toEqual([]);
    expect(reduces(cases, `const a: ${use.replace('= 1', '= true')}`)).toEqual([mismatch]);
  });

  it.each([
    [
      'exact refuses a wider struct',
      '  case exactly { id: Int }: Int',
      'M<struct { id: Int, k: Int }>',
    ],
    ['inclusion refuses a declared struct', '  case struct { tag: String }: Int', 'M<Tagged>'],
    ['a trait refuses what does not meet it', '  case Comparable: Int', 'M<Point>'],
    ['a wider argument is no match for a narrower pattern', '  case Box<Int>: Int', 'M<Box<Int?>>'],
    [
      'an in-binder refuses a type outside the union',
      '  case Box<infer V in Status>: Int',
      'M<Box<String>>',
    ],
    ['`{}` refuses a non-struct', '  case {}: Int', 'M<Int>'],
  ])('does not match: %s', (_, cases, subject) => {
    expect(reduces(cases, `const a: ${subject} = "s"`)).toEqual([]);
  });

  it('binds through the open test, and keeps the inclusion test off a declared struct', () => {
    expect(reduces('  case { tag: infer K }: K', 'const a: M<Tagged> = "x"')).toEqual([]);
    expect(reduces('  case struct { tag: infer K }: Int', 'const a: M<Tagged> = "x"')).toEqual([]);
    expect(
      reduces('  case struct { tag: infer K }: Int', 'const a: M<struct { tag: String }> = "x"'),
    ).toEqual([mismatch]);
  });
});

describe('every old spelling of a condition is an error', () => {
  it.each([
    'fn f<T is Named>(t: T) -> Int: 0',
    'fn f<T is struct { x: Int }>(t: T) -> Int: 0',
    'fn f<S in Status is Named>(s: S) -> Int: 0',
    'fn f<S: { x is Int }>(s: S) -> Int: 0',
    'type M<T> = match T:\n  case Box<infer V is Named>: 1\n  case _: 2',
    'trait Holds:\n  type Key is Named',
  ])('reports `is` in %j', (program) => {
    expect(codesOf(program)).toContain(removedIs);
  });

  it.each([
    'fn f<T is struct>(t: T) -> Int: 0',
    'fn f<T: struct>(t: T) -> Int: 0',
    'type M<T> = match T:\n  case struct: 1\n  case _: 2',
    'type X = Array<struct>',
  ])('reports a bare `struct` in %j', (program) => {
    expect(codesOf(program)).toContain(2401);
  });

  it('keeps `is` as the value test', () => {
    expect(codesOf('fn f(x: Int | String) -> Int: if x is Int: 1 else: 0')).toEqual([]);
  });
});
