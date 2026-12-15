/**
 * Each primitive operation as inline JavaScript over its operands' expressions
 * (definition/instructions/primitive-ops.ts), so an `Int` loop runs as hand-written bigint code.
 *
 * Integer division and remainder guard only the divisor, then use bigint's exact operators. A
 * negative shift, negative power or nonfinite conversion panics through the runtime; its float
 * comparison also supplies the result for an unordered pair. Joining strings spends fuel through
 * the run's `concat` (runtime/run/executions/fuel.ts), so a step can't build an unbounded string.
 */

import type { PrimitiveOp } from '../../definition/instructions/primitive-ops.ts';

const compare = (left: string, right: string) =>
  `(${left} < ${right} ? -1n : ${left} > ${right} ? 1n : 0n)`;

/** The expression computing `op` over `operands`, each an expression. */
export const primitiveExpressions: Readonly<
  Record<PrimitiveOp, (operands: readonly string[]) => string>
> = {
  intAdd: ([a, b]) => `${a} + ${b}`,
  intSubtract: ([a, b]) => `${a} - ${b}`,
  intMultiply: ([a, b]) => `${a} * ${b}`,
  intDivide: ([a, b]) => `${a} / nonZero(${b})`,
  intRemainder: ([a, b]) => `${a} % nonZero(${b})`,
  intPower: ([a, b]) => `intPower(${a}, ${b})`,
  intNegate: ([a]) => `-${a}`,
  intCompare: ([a, b]) => compare(a ?? '', b ?? ''),
  intBitAnd: ([a, b]) => `${a} & ${b}`,
  intBitOr: ([a, b]) => `${a} | ${b}`,
  intBitXor: ([a, b]) => `${a} ^ ${b}`,
  intBitNot: ([a]) => `~${a}`,
  intShiftLeft: ([a, b]) => `shiftLeft(${a}, ${b})`,
  intShiftRight: ([a, b]) => `shiftRight(${a}, ${b})`,
  floatAdd: ([a, b]) => `${a} + ${b}`,
  floatSubtract: ([a, b]) => `${a} - ${b}`,
  floatMultiply: ([a, b]) => `${a} * ${b}`,
  floatDivide: ([a, b]) => `${a} / ${b}`,
  floatPower: ([a, b]) => `${a} ** ${b}`,
  floatNegate: ([a]) => `-${a}`,
  floatCompare: ([a, b]) => `floatCompare(${a}, ${b})`,
  stringConcat: ([a, b]) => `concat(${a}, ${b})`,
  stringCompare: ([a, b]) => compare(a ?? '', b ?? ''),
  floatFromInt: ([a]) => `Number(${a})`,
  intFromFloat: ([a]) => `intFromFloat(${a})`,
};
