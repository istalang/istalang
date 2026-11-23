/** A slash can change lexical goal when layout or parentheses change. Reparse the printed text
 * through the normal scanner and compare its syntax with the original. */
import { expect, it } from 'vitest';
import { roundTripOf } from './format.test-kit.ts';

it.each([
  'a < B > /x/',
  'value<Int> / 2',
  '(value<Int>) / x',
  'value<Int> / x / y',
  'f() > /x/',
  'xs[12\n/3]',
  '0..10 by /x/.pattern.length()',
  '`${12\n/ 3}`',
  '{\n  a\n  / b/\n}',
])('preserves slash syntax when formatting %s', (expression) => {
  const { formatted, actual, expected } = roundTripOf(`fn main(): ${expression}\n`);
  expect(formatted).not.toBe('');
  expect(actual).toEqual(expected);
});
