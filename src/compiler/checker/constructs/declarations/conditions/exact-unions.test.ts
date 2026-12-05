/**
 * `exactly U` beside other relations where `U` is a union (§8.5): it fixes the subject to `U`
 * whole, and `U` meets the rest member by member, as any union meets a condition, however the
 * rest is spelled; so the alternatives an `or` beside it distributes to are met together, by the
 * judge, by implication and by the emptiness a declaration reports.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { codesOf, reduction, takes } from './conditions.test-kit.ts';

const { unmetCondition, uninhabitedCondition } = checkerDiagnostics;

describe('exactly a union, beside other relations', () => {
  it.each([
    'exactly Int | String and (Int | String or Named)',
    'exactly Int | String and (Int | String | Named)',
    'exactly Int | String and (Int or String)',
    'exactly Int | String and Int | String',
    '(Int or String) and exactly Int | String',
    'exactly Int | String and (Int or String or Named)',
  ])('is met by the union, its members meeting `%s` one by one', (condition) => {
    expect(codesOf(`fn f<T: { v: ${condition} }>(t: T) -> Int: 0`)).toEqual([]);
    expect(takes(`{ v: ${condition} }`, 'Box<Int | String>')).toBe(true);
  });

  it.each([
    ['exactly Int | String and (Int or String)', 'Box<Int>'],
    ['exactly Int | String and (Int or String)', 'Box<Int | String | Bool>'],
    ['exactly Int | String and (Int or Named)', 'Box<Int | String>'],
  ])('`%s` is not met by %s', (condition, argument) => {
    expect(takes(`{ v: ${condition} }`, argument)).toBe(false);
  });

  it.each(['exactly Int | String and Int', 'exactly Int | String and (Int or Bool)'])(
    'reports `%s`, one member of the union meeting no alternative',
    (condition) => {
      expect(codesOf(`fn f<T: { v: ${condition} }>(t: T) -> Int: 0`)).toEqual([
        uninhabitedCondition.code,
      ]);
    },
  );

  it.each([
    ['(exactly Int | String and Int) or (exactly Int | String and String)', 'Box<Int | String>'],
    ['exactly Status and ("draft" or "sent")', 'Box<Status>'],
    ['exactly Point | Pixel and ({ x: Int } or { y: Int })', 'Box<Point | Pixel>'],
  ])('`%s` is met by %s, each member taking an alternative of its own', (condition, argument) => {
    expect(takes(`{ v: ${condition} }`, argument)).toBe(true);
  });

  it.each([
    ['exactly Point | Pixel and { x: Int }', 'Box<Point | Pixel>'],
    ['exactly Point | Pixel and ({ x: Int } or { y: Int })', 'Box<Point>'],
  ])('`%s` is not met by %s, a shape taking one member at most', (condition, argument) => {
    expect(takes(`{ v: ${condition} }`, argument)).toBe(false);
  });

  it('reports a union one member of which an `or` beside `exactly` leaves out', () => {
    expect(
      codesOf('fn f<T: { v: exactly Int | String | Bool and (Int or String) }>(t: T) -> Int: 0'),
    ).toEqual([uninhabitedCondition.code]);
  });

  it('matches a case at a nested position, binding what the union pattern finds', () => {
    const pattern = 'case Box<exactly Int | String and (Int or String)>: Int';
    expect(reduction([pattern], 'Box<Int | String>')).toEqual(['1']);
    expect(reduction([pattern], 'Box<Int>')).toEqual(['true']);
    expect(
      reduction(['case Box<exactly infer V | None and (Int or None)>: V'], 'Box<Int?>'),
    ).toEqual(['1']);
  });

  it.each([
    ['exactly Int | String', 'exactly Int | String and (Int or String)'],
    ['exactly Int?', 'exactly Int? and (Int or None)'],
    ['exactly Int | String', 'exactly Int | String and (Int | String | Named)'],
  ])('`%s` and `%s` are one condition, each implying the other', (first, second) => {
    const passing = (given: string, asked: string) =>
      codesOf(
        `fn g<S: { v: ${asked} }>(s: S) -> Int: 0`,
        `fn f<T: { v: ${given} }>(t: T) -> Int: g(t)`,
      );
    expect(passing(first, second)).toEqual([]);
    expect(passing(second, first)).toEqual([]);
  });

  it.each(['exactly Int | String', 'exactly Int | String and (Int or String)'])(
    '`%s` implies an `or` the union meets member by member',
    (given) => {
      const passing = (asked: string) =>
        codesOf(
          `fn g<S: { v: ${asked} }>(s: S) -> Int: 0`,
          `fn f<T: { v: ${given} }>(t: T) -> Int: g(t)`,
        );
      expect(passing('Int or String')).toEqual([]);
      expect(passing('Int or Bool')).toEqual([unmetCondition.code]);
    },
  );

  it('implies an `or` each alternative beside it implies an alternative of', () => {
    const given = 'fn f<T: { v: exactly Int | Label and (Int or Named) }>(t: T) -> Int: g(t)';
    expect(codesOf('fn g<S: { v: Int or Named }>(s: S) -> Int: 0', given)).toEqual([]);
    expect(codesOf('fn g<S: { v: Int or String }>(s: S) -> Int: 0', given)).toEqual([
      unmetCondition.code,
    ]);
  });

  it('implies nothing by an open exact type failing its other relations until it is known', () => {
    expect(
      codesOf(
        'fn g<S: { v: Bool }>(s: S) -> Int: 0',
        'fn f<A, T: { v: exactly A and Int }>(t: T) -> Int: g(t)',
      ),
    ).toEqual([unmetCondition.code]);
  });
  it.each([
    ['exactly Int | String and (Int or String)', []],
    ['exactly Int | String and (Int or String or Named)', []],
    ['exactly Int | String', []],
    ['Int | String', []],
    ['exactly Int | String and (Int or Named)', [unmetCondition.code]],
    ['Named', [unmetCondition.code]],
    ['Int', [unmetCondition.code]],
  ])('implies `%s` in a body passing its parameter on, or is refused', (asked, codes) => {
    expect(
      codesOf(
        `fn g<S: { v: ${asked} }>(s: S) -> Int: 0`,
        'fn f<T: { v: exactly Int | String and (Int or String) }>(t: T) -> Int: g(t)',
      ),
    ).toEqual(codes);
  });
});
