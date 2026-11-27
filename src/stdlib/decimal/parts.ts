/** A Decimal stores units and a nonnegative scale. Both numeric literal construction and
 * arithmetic normalize here. Capacity is checked before expanding a power. */
import type { DecimalParts } from '../../foundation/language/values/decimal.ts';

const radix = 10n;
const literalCapacity = 1_000_000n;

/** Drops insignificant decimal places in one pass over the digits, including long zero runs. */
function trimmed(coefficient: bigint, scale: bigint): DecimalParts {
  if (scale <= 0n || coefficient % radix !== 0n) {
    return { units: coefficient, scale };
  }
  const digits = coefficient.toString();
  let last = digits.length;
  while (digits[last - 1] === '0') {
    last -= 1;
  }
  const zeroes = BigInt(digits.length - last);
  const removed = scale < zeroes ? scale : zeroes;
  return { units: BigInt(digits.slice(0, -Number(removed))), scale: scale - removed };
}

/** Canonicalizes coefficient × 10^exponent within an optional materialization budget. */
export function decimalParts(coefficient: bigint, exponent: bigint): DecimalParts;
export function decimalParts(
  coefficient: bigint,
  exponent: bigint,
  capacity: bigint,
): DecimalParts | undefined;
export function decimalParts(
  coefficient: bigint,
  exponent: bigint,
  capacity?: bigint,
): DecimalParts | undefined {
  if (coefficient === 0n) {
    return { units: 0n, scale: 0n };
  }
  const { units, scale } = trimmed(coefficient, -exponent);
  if (capacity !== undefined) {
    const digits = BigInt(units.toString().length) - (units < 0n ? 1n : 0n);
    if (scale > capacity || digits - (scale < 0n ? scale : 0n) > capacity) {
      return undefined;
    }
  }
  return scale < 0n ? { units: units * radix ** -scale, scale: 0n } : { units, scale };
}

export function decimalConstant(coefficient: bigint, exponent: bigint) {
  const parts = decimalParts(coefficient, exponent, literalCapacity);
  return parts === undefined
    ? { kind: 'outOfRange' as const }
    : { kind: 'value' as const, ...parts };
}
