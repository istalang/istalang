/**
 * Operators that call a function, derived from the one operator table (index.ts), so a new
 * operator is written once.
 */

import {
  type BinaryOperatorOf,
  meaningOf,
  type UnaryOperator,
  type unaryOperators,
} from './index.ts';

/**
 * A binary operator that calls the function its entry names, which gives it meaning for a type
 * (§10.2); the implicit operators call theirs as the language does (`ImplicitOperator`).
 */
export type CallingBinaryOperator = BinaryOperatorOf<'call'>;

/** A prefix operator that calls a function. */
export type CallingUnaryOperator = {
  [Operator in UnaryOperator]: (typeof unaryOperators)[Operator]['meaning']['kind'] extends 'call'
    ? Operator
    : never;
}[UnaryOperator];

/** The chaining operators that call a function, `op_compare` or `includes`, rather than `==`. */
export type ImplicitOperator = BinaryOperatorOf<'order' | 'membership'>;

/** Whether an operator calls `op_compare` or `includes` (`ImplicitOperator`). */
export function isImplicitOperator(kind: string): kind is ImplicitOperator {
  return meaningOf(kind) === 'order' || meaningOf(kind) === 'membership';
}
