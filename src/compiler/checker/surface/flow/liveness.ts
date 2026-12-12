/**
 * Where a variable's life ends on each path of a flow (proposal 25B, rule 3): past its last use,
 * which is the last use of every read borrowing from it too (held-reads.ts), so a variable let go
 * there leaves no borrow reading a value nothing holds.
 *
 * - **A use** reads the variable (a copy out of it at a name, a place rooted at it, a closure
 *   capturing it, an exit testing or returning it), or is where a read borrowing from it is used.
 *   Assigning it whole ends what it held: it is dead just before, unless the assignment reads it.
 *   A release is no use.
 * - **It ends** after a use or an assignment it is dead after, or on an edge into a block it is
 *   dead entering though alive leaving the block the edge leaves, where one branch uses it and
 *   another doesn't.
 * - The flow's own uses only: a variable in a cell lives as long as the closures holding the cell
 *   as well, which a flow doesn't see.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { successorsOf } from './flow-graph.ts';
import type { BlockId, FlowFunction, ValueId } from './flow-ir.ts';
import { borrowsOf, type ReadFacts } from './held-reads.ts';
import { type FlowPosition, positionKey, usesOf } from './uses.ts';

/**
 * Where a variable's life ends: right after the operation or exit at `at`, or on the edge from
 * block `from` into block `to`.
 */
export type LifeEnd =
  | { readonly kind: 'after'; readonly at: FlowPosition }
  | { readonly kind: 'edge'; readonly from: BlockId; readonly to: BlockId };

/** Where `variable`'s life ends on each path of `flow` (the banner). */
export function livesUntil(
  flow: FlowFunction,
  facts: ReadFacts,
  variable: ValueId,
): readonly LifeEnd[] {
  const uses = usesByPosition(flow, facts, variable);
  const entering = liveEntering(uses);
  const ends: LifeEnd[] = [];
  for (const [block, { exit }] of flow.blocks.entries()) {
    const successors = successorsOf(exit);
    if (successors.some((each) => entering[each] === true)) {
      for (const to of successors.filter((each) => entering[each] !== true)) {
        ends.push({ kind: 'edge', from: block, to });
      }
    }
    walkBack(uses, block, entering, (at, alive) => {
      const key = positionKey(at);
      if (!alive && (uses.used.has(key) || uses.assigned.has(key))) {
        ends.push({ kind: 'after', at });
      }
    });
  }
  return ends;
}

/** The positions of `flow` using a variable, and those assigning it whole, by `positionKey`. */
interface Uses {
  readonly flow: FlowFunction;
  readonly used: ReadonlySet<string>;
  readonly assigned: ReadonlySet<string>;
}

/** The positions using `variable`, borrows of it included, and those assigning it whole. */
function usesByPosition(flow: FlowFunction, facts: ReadFacts, variable: ValueId): Uses {
  const { reads, writes } = usesOf(flow);
  const { held, roots, used: borrowed } = borrowsOf(flow, facts);
  const borrowing = [...roots].flatMap(([read, root]) =>
    root === variable && !held.has(read) ? (borrowed.get(read) ?? []) : [],
  );
  return {
    flow,
    used: new Set([...(reads.get(variable) ?? []), ...borrowing].map(positionKey)),
    assigned: new Set((writes.get(variable) ?? []).map(positionKey)),
  };
}

/** Whether the variable is alive entering each block: used before assigned on some path on. */
function liveEntering(uses: Uses): readonly boolean[] {
  const { flow } = uses;
  const live = flow.blocks.map(() => false);
  for (let changed = true; changed; ) {
    changed = false;
    for (let block = flow.blocks.length - 1; block >= 0; block -= 1) {
      if (!live[block] && walkBack(uses, block, live)) {
        live[block] = true;
        changed = true;
      }
    }
  }
  return live;
}

/**
 * Walks `block` back from its exit, alive leaving it where alive `entering` a block it goes to,
 * telling `visit` each position and whether the variable is alive after it; whether it is alive
 * entering the block.
 */
function walkBack(
  { flow, used, assigned }: Uses,
  block: BlockId,
  entering: readonly boolean[],
  visit?: (at: FlowPosition, alive: boolean) => void,
): boolean {
  const { operations, exit } = flow.blocks[block] ?? unreachable(`No block ${block}.`);
  let alive = successorsOf(exit).some((each) => entering[each] === true);
  for (let index = operations.length; index >= 0; index -= 1) {
    const at = { block, index };
    visit?.(at, alive);
    const key = positionKey(at);
    alive = used.has(key) || (alive && !assigned.has(key));
  }
  return alive;
}
