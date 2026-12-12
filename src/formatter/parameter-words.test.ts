/**
 * Formatting parameter words and `confined` (§6.1, §6.4, §9): printed in their canonical order,
 * `mut` before `esc` and `confined` first in a head, and reparsing to the tree printed.
 */

import { describe, expect, it } from 'vitest';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatText } from './format.ts';

describe('parameter words (§6.1)', () => {
  it('print as written, in canonical order', () => {
    const text = lines(
      'fn f(mut xs: Array<Int>, esc o: Order, r: R) -> Int: 1',
      'fn h(mut esc Point{x, y}) -> Int: x',
      'fn g(f: fn(mut A, esc T) -> A, h: Fn<(mut esc A,), Unit>): ()',
      'fn run(): const total = xs.reduce(0, fn(mut acc, x): acc + x)',
      'confined extern fn push<T>(self: &Array<T>, esc item: T)',
      'trait Sized { confined fn size(self: Self) -> Int }',
    );
    expect(formatText(text)).toBe(text);
    const { actual, expected } = roundTripOf(text);
    expect(actual).toEqual(expected);
  });

  it('print words in their canonical order, whatever order they were written in', () => {
    expect(formatText('fn f(esc mut x: T, y: fn(esc mut A)): ()\n')).toBe(
      'fn f(mut esc x: T, y: fn(mut esc A)): ()\n',
    );
    expect(formatText('extern confined fn f()\n')).toBe('confined extern fn f()\n');
  });
});
