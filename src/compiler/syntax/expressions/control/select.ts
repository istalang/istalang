/**
 * `select` (§15.4), and the cases it holds without the ones the parser refused.
 */

import type { Block } from '../../statements/index.ts';
import type { Identifier, Invalid, NodeOf } from '../../tree/node.ts';
import type { Expression } from '../index.ts';
import type { ElseClause } from './index.ts';

/**
 * `await select:`, which waits for a case's future, or `select:` with an `else`, which chooses at
 * once (§15.4). The two are different constructs, so `await select` is one node, never an Await.
 */
export interface Select extends NodeOf<'Select'> {
  readonly awaits: boolean;
  readonly cases: readonly (SelectCase | Invalid)[];
  readonly elseClause: ElseClause | undefined;
}

/** `case future as name: body`. */
export interface SelectCase extends NodeOf<'SelectCase'> {
  readonly future: Expression;
  readonly binding: Identifier | undefined;
  readonly body: Block;
}

/** A `select`'s cases, without the invalid ones the parser reported. */
export function selectCasesOf(node: Select): readonly SelectCase[] {
  return node.cases.filter((each) => each.kind === 'SelectCase');
}
