/**
 * Comparisons (§10.2): a binary whose operator could chain, `a < b`, `x in c`, `a == b`. A chain of
 * them is sugar for its links joined by `and`
 * (checker/constructs/desugaring/chained-comparisons.ts), so every phase after checking meets them
 * one at a time.
 */

import { type BinaryOperatorOf, meaningOf } from './index.ts';
import type { Binary } from './nodes.ts';

/** A binary comparing its two operands. */
export type Comparison = Binary & { readonly operator: ChainingOperator };

export function isComparison(node: Binary): node is Comparison {
  return isChainingOperator(node.operator);
}

/**
 * The operators that compare two values: the orderings and equality. A struct pattern tests a
 * field with one (§11.3).
 */
export type ComparisonOperator = BinaryOperatorOf<'order' | 'equality'>;

/** Whether a token kind is one of the operators comparing two values. */
export function isComparisonOperator(kind: string): kind is ComparisonOperator {
  return meaningOf(kind) === 'order' || meaningOf(kind) === 'equality';
}

/**
 * The operators two or more of which in a row are one chain, as in Python: comparisons and `in`.
 */
export type ChainingOperator = BinaryOperatorOf<'order' | 'equality' | 'membership'>;

/** Whether an operator joins a chain (`ChainingOperator`). */
export function isChainingOperator(kind: string): kind is ChainingOperator {
  return isComparisonOperator(kind) || meaningOf(kind) === 'membership';
}

/**
 * Each comparison as its right operand reads it, `3 == c` as `c == 3` and `18 < c` as `c > 18`: how
 * one records where only its right operand's type does (§10.2).
 */
export const mirrored = {
  '==': '==',
  '!=': '!=',
  '<': '>',
  '<=': '>=',
  '>': '<',
  '>=': '<=',
} as const satisfies Record<ComparisonOperator, ComparisonOperator>;
