/** `x is not P` (§11.3) printed as written, at `is` precedence. */

import { expect, it } from 'vitest';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatText } from './format.ts';

it('prints it as written, parenthesized as is would be', () => {
  const text = lines(
    'fn f(x: Int?, y: Bool) -> Bool:',
    '  if x is not None and not y: x is not 1',
    '  else: (x is not None) == y',
  );
  expect(formatText(text)).toBe(text);
  const { actual, expected } = roundTripOf(text);
  expect(actual).toEqual(expected);
});
