/**
 * The primitive operations every backend implements in its own code, inline, never as a call
 * (ir-first design, decision 8): arithmetic, comparison and conversion of `Int`, `Float` and
 * `String`, so an `Int` loop runs as fast as hand-written code over the same representation.
 *
 * Each is the standard extern it stands for (`primitiveOfExtern`), which lowering replaces by the
 * operation: the extern keeps its declaration, so operators resolve like any call, and has no
 * native. Mixed operands (`Int + Float`) are Istalang overloads over `Float.from`, so every
 * operation takes operands of one type.
 *
 * - `Int` is unbounded; `floorDivide` rounds toward negative infinity and `op_remainder` takes the
 *   divisor's sign, each panicking on a zero divisor; bitwise operations are on an unbounded two's
 *   complement; a negative shift count or power exponent panics.
 * - `op_compare` gives a negative, zero or positive `Int`: `Float` NaN compares equal to NaN and below
 *   every number, `String` compares UTF-16 code units.
 * - `Int.from` truncates toward zero, panicking on NaN and the infinities.
 */

import { z } from 'zod';
import { operatorFunctions } from '../../foundation/language/well-known/implicit-calls.ts';
import { languageModules } from '../../foundation/language/well-known/index.ts';
import { nativeKeysOf } from '../extern-key.ts';

export const primitiveOp = z.enum([
  'intAdd',
  'intSubtract',
  'intMultiply',
  'intFloorDivide',
  'intRemainder',
  'intPower',
  'intNegate',
  'intCompare',
  'intBitAnd',
  'intBitOr',
  'intBitXor',
  'intBitNot',
  'intShiftLeft',
  'intShiftRight',
  'floatAdd',
  'floatSubtract',
  'floatMultiply',
  'floatDivide',
  'floatPower',
  'floatNegate',
  'floatCompare',
  'stringConcat',
  'stringCompare',
  'floatFromInt',
  'intFromFloat',
]);

export type PrimitiveOp = z.output<typeof primitiveOp>;

const math = nativeKeysOf(languageModules.math);
const strings = nativeKeysOf(languageModules.strings);

/** The standard extern, by its key, each primitive operation stands for. */
export const primitiveOfExtern: Readonly<Record<string, PrimitiveOp>> = {
  [math.of(operatorFunctions.add, 'Int', 'Int')]: 'intAdd',
  [math.of(operatorFunctions.subtract, 'Int', 'Int')]: 'intSubtract',
  [math.of(operatorFunctions.multiply, 'Int', 'Int')]: 'intMultiply',
  [math.of('floorDivide', 'Int', 'Int')]: 'intFloorDivide',
  [math.of(operatorFunctions.remainder, 'Int', 'Int')]: 'intRemainder',
  [math.of(operatorFunctions.power, 'Int', 'Int')]: 'intPower',
  [math.of(operatorFunctions.negate, 'Int')]: 'intNegate',
  [math.of(operatorFunctions.compare, 'Int', 'Int')]: 'intCompare',
  [math.of(operatorFunctions.bitAnd, 'Int', 'Int')]: 'intBitAnd',
  [math.of(operatorFunctions.bitOr, 'Int', 'Int')]: 'intBitOr',
  [math.of(operatorFunctions.bitXor, 'Int', 'Int')]: 'intBitXor',
  [math.of(operatorFunctions.bitNot, 'Int')]: 'intBitNot',
  [math.of(operatorFunctions.shiftLeft, 'Int', 'Int')]: 'intShiftLeft',
  [math.of(operatorFunctions.shiftRight, 'Int', 'Int')]: 'intShiftRight',
  [math.of(operatorFunctions.add, 'Float', 'Float')]: 'floatAdd',
  [math.of(operatorFunctions.subtract, 'Float', 'Float')]: 'floatSubtract',
  [math.of(operatorFunctions.multiply, 'Float', 'Float')]: 'floatMultiply',
  [math.of(operatorFunctions.divide, 'Float', 'Float')]: 'floatDivide',
  [math.of(operatorFunctions.power, 'Float', 'Float')]: 'floatPower',
  [math.of(operatorFunctions.negate, 'Float')]: 'floatNegate',
  [math.of(operatorFunctions.compare, 'Float', 'Float')]: 'floatCompare',
  [strings.of(operatorFunctions.add, 'String', 'String')]: 'stringConcat',
  [strings.of(operatorFunctions.compare, 'String', 'String')]: 'stringCompare',
  [math.ofStatic('Float', 'from', 'Int')]: 'floatFromInt',
  [math.ofStatic('Int', 'from', 'Float')]: 'intFromFloat',
};
