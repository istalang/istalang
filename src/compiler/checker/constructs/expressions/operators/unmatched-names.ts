/**
 * Names an `is` binds beside a recorded value (§10.2, §11.3). `and` runs its right side only where
 * its left holds, so a name an `is` on its left binds is bound there. A recorded value's `and` runs
 * both sides, matched or not, and what it gives is no `Bool` telling which: past it, a name its
 * right side binds may hold nothing, so a use of one is refused. Inside that side, `c and (x is Int
 * as n and n > 1)`, the name is bound as ever.
 */

import { type Expression, unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { Binary } from '../../../../syntax/expressions/operators/nodes.ts';
import { encloses } from '../../../../syntax/tree/span-order.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

/** Reports each name the right side of `node`, an `and`, reads that its left may leave unbound. */
export function refuseUnmatchedNames(context: BodyContext, node: Binary): void {
  const unmatched = runMatchedOrNot(context, node.left);
  if (unmatched.length === 0) {
    return;
  }
  const { checker, module } = context;
  for (const name of nodesUnder(checker.inputs.treeOf(module), node.right)) {
    const entity = name.kind === 'Identifier' ? context.entityOf(name) : undefined;
    if (
      name.kind === 'Identifier' &&
      entity?.kind === 'variable' &&
      unmatched.some((side) => encloses(side.span, entity.name.span))
    ) {
      context.report(checkerDiagnostics.recordedMatch(name.span, name.text));
    }
  }
}

/** The sides `condition`'s recorded `and`s run whether or not what stands before them holds. */
function runMatchedOrNot(context: BodyContext, condition: Expression): readonly Expression[] {
  const bare = unparenthesized(condition);
  if (bare.kind !== 'Binary' || bare.operator !== 'and') {
    return [];
  }
  const { left, right } = bare;
  const own = context.calls.of(bare) === undefined ? [] : [right];
  return [...own, ...runMatchedOrNot(context, left), ...runMatchedOrNot(context, right)];
}
