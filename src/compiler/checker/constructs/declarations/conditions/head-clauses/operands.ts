/**
 * A head's clause cut into what each part names (§8.2, §8.6): a struct's or an enum's `implements`,
 * a trait's or a shape's `extends`. The syntax only cuts the clause into operands with spans, so
 * each names its own mistakes where written; what an operand may be is each clause's to judge, on
 * its meaning. Neither clause takes an `or`: one asserts, the other adds, everything it names.
 */

import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import type { ConditionNode, ConditionPartNode } from '../../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../../syntax/types/index.ts';
import { unparenthesizedType } from '../../../../../syntax/types/readings.ts';

/** Whether `condition`, or a group in it, joins alternatives with `or`. */
export function joinsAlternatives(condition: ConditionNode): boolean {
  return (
    condition.alternatives.length > 1 ||
    condition.alternatives
      .flat()
      .some((term) => term.kind === 'ConditionGroup' && joinsAlternatives(term.condition))
  );
}

/** An operand of a clause's part, and where it is written. */
export interface ClauseOperand {
  readonly operand: TypeNode;
  readonly at: AnchoredSpan;
}

/**
 * The operands `part` asks of, each where it is written: a bare or `extends` part's `&` operands,
 * parentheses dropped, each a trait or a shape of its own; another relation's whole part.
 */
export function operandsOf(part: ConditionPartNode): readonly ClauseOperand[] {
  if (part.relation !== undefined && part.relation !== 'extends') {
    return [{ operand: part.operand, at: part.span }];
  }
  return meetOperandsOf(part.operand).map((operand) => ({ operand, at: operand.span }));
}

/** `node`'s operands through its `&`, parentheses dropped. */
function meetOperandsOf(node: TypeNode): readonly TypeNode[] {
  const inner = unparenthesizedType(node);
  return inner.kind === 'MeetType' ? inner.parts.flatMap(meetOperandsOf) : [inner];
}
