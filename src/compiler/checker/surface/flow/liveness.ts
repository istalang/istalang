/**
 * Where a holder's life ends on each path of a flow (proposal 25B, rule 3): a variable's, or a
 * read's that holds its value (held-reads.ts), a holder of its own. It ends past its last use,
 * which is the last use of every read borrowing from it too, so a holder let go there leaves no
 * borrow reading a value nothing holds.
 *
 * - **A use** reads the variable (a copy out of it at a name, a place rooted at it, a closure
 *   capturing it, an exit testing or returning it), or is where a read borrowing from it is used:
 *   for a held read, a part read out of it that holds nothing itself.
 *   Assigning it whole ends what it held: it is dead just before, unless the assignment reads it.
 *   A release is no use.
 * - **It ends** after a use or an assignment it is dead after, or on an edge into a block it is
 *   dead entering though alive leaving the block the edge leaves, where one branch uses it and
 *   another doesn't.
 * - The flow's own uses only: a variable in a cell lives as long as the closures holding the cell
 *   as well, which a flow doesn't see.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { successorsOf } from './flow-graph.ts';
import type { BlockId, FlowFunction, ValueId } from './flow-ir.ts';
import { borrowsOf, type ReadFacts } from './held-reads.ts';
import { type FlowPosition, positionKey, usesOf } from './uses.ts';

/**
 * Where a holder's life ends: right after the operation or exit at `at`, or on the edge from
 * block `from` into block `to`.
 */
export type LifeEnd =
  | { readonly kind: 'after'; readonly at: FlowPosition }
  | { readonly kind: 'edge'; readonly from: BlockId; readonly to: BlockId };

/** Where each holder of `flow`, a variable or a held read, dies on each path (the banner). */
export function lifeEndsOf(
  flow: FlowFunction,
  facts: ReadFacts,
): ReadonlyMap<ValueId, readonly LifeEnd[]> {
  return new Map(
    [...usesByValue(flow, facts, 'holders')].map(
      ([holder, uses]) => [holder, lifeEnds(uses)] as const,
    ),
  );
}

/**
 * Whether each value of `flow` is alive right after each position: used on some path on before
 * it is assigned whole (the banner's uses). A temporary, written once, is alive until its last use.
 */
export function liveAfterOf(
  flow: FlowFunction,
  facts: ReadFacts,
): (variable: ValueId, at: FlowPosition) => boolean {
  const alive = new Map(
    [...usesByValue(flow, facts, 'values')].map(([variable, uses]) => {
      const entering = liveEntering(uses);
      const after = new Set<string>();
      for (const block of flow.blocks.keys()) {
        walkBack(uses, block, entering, (at, live) => {
          if (live) {
            after.add(positionKey(at));
          }
        });
      }
      return [variable, after] as const;
    }),
  );
  return (variable, at) => alive.get(variable)?.has(positionKey(at)) === true;
}

/**
 * What each holder of `flow`, or each value, is used and assigned at, a read borrowing from it
 * counted a use.
 */
function usesByValue(
  flow: FlowFunction,
  facts: ReadFacts,
  of: 'holders' | 'values',
): ReadonlyMap<ValueId, Uses> {
  const borrows = borrowsOf(flow, facts);
  const { reads, writes } = usesOf(flow);
  const borrowing = new Map<ValueId, FlowPosition[]>();
  for (const [read, root] of borrows.roots) {
    if (!borrows.held.has(read)) {
      memo(borrowing, root, () => []).push(...(borrows.used.get(read) ?? []));
    }
  }
  // A held read's own uses are its parts' that hold nothing too (held-reads.ts `Borrows.used`).
  const usedBy = (value: ValueId) =>
    borrows.held.has(value)
      ? (borrows.used.get(value) ?? [])
      : [...(reads.get(value) ?? []), ...(borrowing.get(value) ?? [])];
  return new Map(
    flow.values.flatMap((found, value) =>
      of === 'values' || found.kind === 'variable' || borrows.held.has(value)
        ? [
            [
              value,
              {
                flow,
                used: positionsOf(usedBy(value)),
                assigned: positionsOf(writes.get(value) ?? []),
              },
            ] as const,
          ]
        : [],
    ),
  );
}

/** Where a variable `uses` speaks of dies on each path. */
function lifeEnds(uses: Uses): readonly LifeEnd[] {
  const entering = liveEntering(uses);
  const ends: LifeEnd[] = [];
  for (const [block, { exit }] of uses.flow.blocks.entries()) {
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

function positionsOf(positions: readonly FlowPosition[]): ReadonlySet<string> {
  return new Set(positions.map(positionKey));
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
