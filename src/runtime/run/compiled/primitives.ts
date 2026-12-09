/**
 * The guards and operations generated code uses where JavaScript differs from Istalang: arithmetic
 * failures raise a language Panic, float comparisons include an unordered case, and control
 * reaching code no path reaches throws (a lowering bug). The backend emits bigint division and
 * remainder over a checked divisor (codegen/instructions/primitives.ts).
 */

import { Unreachable } from '../../../foundation/structures/unreachable.ts';
import { Panic } from '../../natives/panic.ts';

function nonZero(by: bigint): bigint {
  if (by === 0n) {
    throw new Panic('Division by zero.');
  }
  return by;
}

function intPower(base: bigint, exponent: bigint): bigint {
  if (exponent < 0n) {
    throw new Panic(`${base} to the power ${exponent} is no int; use a float base.`);
  }
  return base ** exponent;
}

/** A shift's count; a negative one panics, as Python's does, where a bigint's would shift back. */
function shiftCount(count: bigint): bigint {
  if (count < 0n) {
    throw new Panic(`A shift count can't be negative, as ${count} is.`);
  }
  return count;
}

// biome-ignore-start lint/suspicious/noBitwiseOperators: these are the language's shift operators.
function shiftLeft(value: bigint, count: bigint): bigint {
  return value << shiftCount(count);
}

function shiftRight(value: bigint, count: bigint): bigint {
  return value >> shiftCount(count);
}
// biome-ignore-end lint/suspicious/noBitwiseOperators: these are the language's shift operators.

/**
 * A comparison's result as the int `op_compare` returns (§10.2). One int can't say "unordered", so a
 * NaN compares as equal; `==` alone follows IEEE 754 and finds NaN equal to nothing.
 */
function floatCompare(left: number, right: number): bigint {
  const difference = left - right;
  return Number.isNaN(difference) ? 0n : BigInt(Math.sign(difference));
}

/** A float's int, truncated toward zero; a float that is no number has none, a bug. */
function intFromFloat(value: number): bigint {
  if (!Number.isFinite(value)) {
    throw new Panic(`${value} has no int.`);
  }
  return BigInt(Math.trunc(value));
}

/** Helpers exposed to generated code as rt.primitives (codegen/emit.ts). */
export const calledPrimitives = {
  nonZero,
  intPower,
  shiftLeft,
  shiftRight,
  floatCompare,
  intFromFloat,
};

/** What compiled code throws where control reaches code no path reaches: a lowering bug. */
export function unreachableHere(): Error {
  return new Unreachable('Control reached code no path reaches.');
}
