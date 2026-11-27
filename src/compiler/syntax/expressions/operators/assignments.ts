/**
 * Assignment operators, plain and compound, derived from the one operator table (index.ts), so a
 * new operator is written once.
 */

import type { TokenKind } from '../../tokens/index.ts';
import type { BinaryOperator } from './index.ts';

/** `=` and the compound assignments; `x += y` means `x = x + y` (§10.2). */
const assignmentOperators = [
  '=',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '**=',
  '&=',
  '|=',
  '^=',
  '<<=',
  '>>=',
] as const satisfies readonly TokenKind[];

export type AssignmentOperator = (typeof assignmentOperators)[number];

/** A compound assignment: one that applies a binary operator. */
export type CompoundAssignment = Exclude<AssignmentOperator, '='>;

const assignmentOperatorSet: ReadonlySet<string> = new Set(assignmentOperators);

/** Whether a token kind is an assignment operator. */
export function isAssignmentOperator(kind: string): kind is AssignmentOperator {
  return assignmentOperatorSet.has(kind);
}

/** The binary operator a compound assignment applies: `+` for `+=`. */
export function compoundOperator(assignment: CompoundAssignment): CompoundOf<CompoundAssignment> {
  return assignment.slice(0, -1) as CompoundOf<CompoundAssignment>;
}

/** The binary operator spelled before the `=` of a compound assignment. */
type CompoundOf<Assignment> = Assignment extends `${infer Operator}=`
  ? Extract<Operator, BinaryOperator>
  : never;
