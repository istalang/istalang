/**
 * Where a holder's life ends on each path of a flow (proposal 25B, rule 3): a variable's, or a
 * read's that holds its value (held-reads.ts), a holder of its own. It ends past its last use,
 * which is the last use of every read borrowing from it too, so a holder let go there leaves no
 * borrow reading a value nothing holds.
 *
 * - **A use** reads the holder (a copy out of it at a name, a place rooted at it, a closure
 *   capturing it, an exit testing or returning it), or is where a read borrowing from it is used:
 *   for a read, a part read out of it that holds nothing itself.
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
import { predecessorsOf, successorsOf } from './flow-graph.ts';
import type { BlockId, FlowBlock, FlowFunction, ValueId } from './flow-ir.ts';
import { borrowsOf, type ReadFacts } from './held-reads.ts';
import { type FlowPosition, usesOf } from './uses.ts';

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
): (value: ValueId, at: FlowPosition) => boolean {
  const lives = new Map<ValueId, Life>();
  const usesOfValues = usesByValue(flow, facts, 'values');
  return (value, at) => {
    const uses = usesOfValues.get(value);
    return uses !== undefined && memo(lives, value, () => lifeOf(uses)).isAliveAfter(at);
  };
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
  // A read's uses are its parts' that hold nothing too (held-reads.ts `Borrows.used`).
  const usedBy = (value: ValueId) => [
    ...(borrows.used.get(value) ?? reads.get(value) ?? []),
    ...(borrowing.get(value) ?? []),
  ];
  return new Map(
    flow.values.flatMap((found, value) =>
      of === 'values' || found.kind === 'variable' || borrows.held.has(value)
        ? [
            [
              value,
              {
                flow,
                events: eventsAt(usedBy(value), writes.get(value) ?? []),
              },
            ] as const,
          ]
        : [],
    ),
  );
}

/** Where the holder `uses` speaks of dies on each path. */
function lifeEnds(uses: Uses): readonly LifeEnd[] {
  const { flow, events } = uses;
  const { entered, left, isAliveAfter } = lifeOf(uses);
  const blocks = [...new Set([...events.keys(), ...left])].sort((first, second) => first - second);
  return blocks.flatMap((block): readonly LifeEnd[] => [
    ...(left.has(block) ? successorsOf(blockAt(flow, block).exit) : [])
      .filter((to) => !entered.has(to))
      .map((to) => ({ kind: 'edge' as const, from: block, to })),
    ...(events.get(block) ?? [])
      .map(({ index }) => ({ block, index }))
      .filter((at) => !isAliveAfter(at))
      .map((at) => ({ kind: 'after' as const, at }))
      .reverse(),
  ]);
}

/** Where `flow` uses a value or assigns it whole. */
interface Uses {
  readonly flow: FlowFunction;
  /** What each block does to it, in the block's order. */
  readonly events: ReadonlyMap<BlockId, readonly Event[]>;
}

/** What an operation or an exit does to a value: one that uses it reads it before assigning it. */
interface Event {
  readonly index: number;
  readonly uses: boolean;
}

function eventsAt(
  used: readonly FlowPosition[],
  assigned: readonly FlowPosition[],
): ReadonlyMap<BlockId, readonly Event[]> {
  const byBlock = new Map<BlockId, Map<number, Event>>();
  for (const { block, index } of assigned) {
    memo(byBlock, block, () => new Map()).set(index, { index, uses: false });
  }
  for (const { block, index } of used) {
    memo(byBlock, block, () => new Map()).set(index, { index, uses: true });
  }
  return new Map(
    [...byBlock].map(([block, events]) => [
      block,
      [...events.values()].sort((first, second) => first.index - second.index),
    ]),
  );
}

/** Where a value is alive: the blocks it is alive entering, those it is alive leaving. */
interface Life {
  readonly entered: ReadonlySet<BlockId>;
  readonly left: ReadonlySet<BlockId>;
  readonly isAliveAfter: (at: FlowPosition) => boolean;
}

/**
 * Where the value `uses` speaks of is alive: walked back from the blocks using it first, through
 * those that do nothing to it, so it costs what of the flow the value lives through, not the whole
 * flow for every value.
 */
function lifeOf({ flow, events }: Uses): Life {
  const predecessors = predecessorsOf(flow);
  const entered = new Set(
    [...events].flatMap(([block, [first]]) => (first?.uses === true ? [block] : [])),
  );
  const left = new Set<BlockId>();
  // A set iterates what is added to it on the way.
  for (const block of entered) {
    for (const from of predecessors.get(block) ?? []) {
      left.add(from);
      if (!events.has(from)) {
        entered.add(from);
      }
    }
  }
  const isAliveAfter = ({ block, index }: FlowPosition) =>
    events.get(block)?.find((event) => event.index > index)?.uses ?? left.has(block);
  return { entered, left, isAliveAfter };
}

function blockAt(flow: FlowFunction, block: BlockId): FlowBlock {
  return flow.blocks[block] ?? unreachable(`No block ${block}.`);
}
