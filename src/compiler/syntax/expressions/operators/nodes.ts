/**
 * Operator nodes: unary, binary, chained comparisons and ranges.
 */

import type { NodeOf } from '../../tree/node.ts';
import type { Expression } from '../index.ts';
import type { ChainingOperator } from './comparisons.ts';
import type { BinaryOperator, UnaryOperator } from './index.ts';

export interface Unary extends NodeOf<'Unary'> {
  readonly operator: UnaryOperator;
  readonly operand: Expression;
}

export interface Binary extends NodeOf<'Binary'> {
  readonly left: Expression;
  readonly operator: BinaryOperator;
  readonly right: Expression;
}

/**
 * Two or more comparisons in a row, `in` and `not in` included, `a < b <= c`: each operand
 * compared with the next, `b` read once. A single comparison is a `Binary`.
 */
export interface ChainedComparison extends NodeOf<'ChainedComparison'> {
  readonly operands: readonly Expression[];
  /** One fewer than the operands: `operators[i]` compares `operands[i]` with `operands[i + 1]`. */
  readonly operators: readonly ChainingOperator[];
}

/** `a..b`, `a..=b`, the open forms `..b`, `a..`, `..`, and any of them with `by step`. */
export interface Range extends NodeOf<'Range'> {
  readonly start: Expression | undefined;
  readonly isInclusive: boolean;
  readonly end: Expression | undefined;
  readonly step: Expression | undefined;
}
