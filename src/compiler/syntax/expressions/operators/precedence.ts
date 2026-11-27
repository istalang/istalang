/**
 * Operator levels, as the parser and the formatter read them, derived from the one operator table
 * (index.ts), so a new operator is written once.
 */

import { type BinaryOperator, type BinaryOperatorEntry, binaryOperators } from './index.ts';

export type PrecedenceLevel = (typeof precedenceLevels)[number];

/**
 * Where the operators without an entry above sit. `is` shares the comparison level, `..` the range
 * level, and a short form, `g f(x)`, prefix `await`'s (§6.5). `as` has its own, between them, so
 * `a + b as T` upcasts the sum and `x as T == y` compares the upcast value, as in Swift.
 */
export const operatorLevels = {
  await: 'prefix',
  shortForm: 'prefix',
  dereference: 'prefix',
  reference: 'prefix',
  is: 'comparison',
  upcast: 'upcast',
  range: 'range',
} as const satisfies Record<string, PrecedenceLevel>;

/** The level just above `level`. */
export function tighterLevel(level: PrecedenceLevel): PrecedenceLevel {
  return precedenceLevels[precedenceLevels.indexOf(level) + 1] ?? 'postfix';
}

/**
 * The level the right operand of `operator` parses at: one tighter than its own for a
 * left-associative operator, so equal levels group to the left; its own for a right-associative
 * one, so they group to the right, and no tighter than prefix, so `2 ** -1` reads as written.
 */
export function rightOperandLevel(operator: BinaryOperator): PrecedenceLevel {
  const { level, associativity }: BinaryOperatorEntry = binaryOperators[operator];
  if (associativity !== 'right') {
    return tighterLevel(level);
  }
  return bindingPower(level) < bindingPower('prefix') ? level : 'prefix';
}

/** A level's binding power: higher binds tighter. */
export function bindingPower(level: PrecedenceLevel): number {
  return precedenceLevels.indexOf(level) + 1;
}

const precedenceLevels = [
  'coalesce',
  'or',
  'and',
  'not',
  'comparison',
  'upcast',
  'range',
  'bitwiseOr',
  'bitwiseXor',
  'bitwiseAnd',
  'shift',
  'additive',
  'multiplicative',
  'prefix',
  'power',
  'postfix',
] as const;
