/**
 * `match`, `is` and `is not` (§11), and the cases a `match` holds without the ones the parser
 * refused.
 */

import type { Pattern } from '../../patterns/index.ts';
import type { Block } from '../../statements/index.ts';
import type { Invalid, NodeOf } from '../../tree/node.ts';
import type { Expression } from '../index.ts';

export interface Match extends NodeOf<'Match'> {
  readonly subject: Expression;
  readonly cases: readonly (MatchCase | Invalid)[];
}

/** `case pattern if guard: body`. */
export interface MatchCase extends NodeOf<'MatchCase'> {
  readonly pattern: Pattern;
  readonly guard: Expression | undefined;
  readonly body: Block;
}

/** `x is Pattern`. */
export interface Is extends NodeOf<'Is'> {
  readonly subject: Expression;
  readonly pattern: Pattern;
}

/** `x is not Pattern`: `not (x is Pattern)`, binding nothing. */
export interface IsNot extends NodeOf<'IsNot'> {
  readonly subject: Expression;
  readonly pattern: Pattern;
}

/** A `match`'s cases, without the invalid ones the parser reported. */
export function casesOf(node: Match): readonly MatchCase[] {
  return node.cases.filter((each) => each.kind === 'MatchCase');
}
