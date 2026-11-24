/** The capacity check measures the canonical value before expanding a positive exponent. */
import { expect, it } from 'vitest';
import { decimalParts } from './parts.ts';

it('bounds coefficient digits and scale after removing insignificant zeros', () => {
  expect(decimalParts(1000n, -3n, 1n)).toEqual({ units: 1n, scale: 0n });
  expect(decimalParts(-10n, -4n, 3n)).toEqual({ units: -1n, scale: 3n });
  expect(decimalParts(4n, 2n, 3n)).toEqual({ units: 400n, scale: 0n });
  expect(decimalParts(4n, 3n, 3n)).toBeUndefined();
  expect(decimalParts(10n, -5n, 3n)).toBeUndefined();
  expect(decimalParts(0n, 999999999n, 1n)).toEqual({ units: 0n, scale: 0n });
});
