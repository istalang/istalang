/** A numeric producer keeps the integer it proves or the decimal digits a Float spelling wrote.
 * Its semantic identity is independent of the token or expression that supplied it. */
import type { Expression } from '../index.ts';
import { unparenthesized } from '../index.ts';

export type NumericSource =
  | { readonly kind: 'integer'; readonly value: bigint }
  | { readonly kind: 'fraction'; readonly spelling: string };

/** The number written by a literal or its unary negation, including signed Float zero. */
export function signedNumberOf(node: Expression): NumericSource | undefined {
  const negative = node.kind === 'Unary' && node.operator === '-';
  const operand = negative ? unparenthesized(node.operand) : node;
  switch (operand.kind) {
    case 'IntegerLiteral':
      return { kind: 'integer', value: negative ? -operand.value : operand.value };
    case 'FloatLiteral':
      return { kind: 'fraction', spelling: negative ? `-${operand.spelling}` : operand.spelling };
    default:
      return undefined;
  }
}

/** The IEEE representation of a fractional constant when a destination chooses Float. */
export function defaultFloat(spelling: string): number {
  return Number(spelling);
}

/** The signed coefficient and exponent of a decimal spelling, with separators already removed. */
export function decimalDigits(spelling: string): readonly [bigint, bigint] {
  const [mantissa = '', power = '0'] = spelling.toLowerCase().split('e');
  const [whole = '', fraction = ''] = mantissa.split('.');
  return [BigInt(whole + fraction), BigInt(power) - BigInt(fraction.length)];
}

/** Write the exact digits in ordinary notation when it fits the spelling, otherwise an exponent. */
export function exactDecimalText(spelling: string): string {
  const [coefficient, power] = decimalDigits(spelling);
  if (coefficient === 0n) {
    return spelling.startsWith('-') ? '-0.0' : '0.0';
  }
  const sign = coefficient < 0n ? '-' : '';
  const digits = (coefficient < 0n ? -coefficient : coefficient).toString();
  const point = BigInt(digits.length) + power;
  const limit = BigInt(spelling.length);
  if (point > limit || -point > limit) {
    return `${coefficient}e${power}`;
  }
  const at = Number(point);
  if (at >= digits.length) {
    return sign + digits.padEnd(at, '0');
  }
  const integral = at <= 0 ? '0' : digits.slice(0, at);
  const tail = at <= 0 ? '0'.repeat(-at) + digits : digits.slice(at);
  let end = tail.length;
  while (end > 0 && tail[end - 1] === '0') {
    end -= 1;
  }
  const fraction = tail.slice(0, end);
  return sign + integral + (fraction === '' ? '' : `.${fraction}`);
}

/**
 * Equality for reuse of checked digits and inference bounds. Extra spellings remain conservative.
 */
export function sameNumberSource(
  left: NumericSource | undefined,
  right: NumericSource | undefined,
): boolean {
  if (left === right) {
    return true;
  }
  if (left?.kind === 'integer' && right?.kind === 'integer') {
    return left.value === right.value;
  }
  return (
    left?.kind === 'fraction' && right?.kind === 'fraction' && left.spelling === right.spelling
  );
}
