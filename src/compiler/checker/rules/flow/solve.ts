/**
 * Running a rule forward over a flow function (../../surface/flow/flow-ir.ts): a rule's state flows
 * through the blocks as the code runs, joining where paths meet, around a loop until what reaches
 * its top stops growing, and nowhere past a `return` or a stop. Blocks no path reaches are never
 * run.
 *
 * - **Blocks run in passes over their reverse postorder,** each pass running those reached anew, so
 *   paths meeting have joined before what follows them runs, and a loop's top runs again only once
 *   its whole body has. Run as they came to wait, a loop of many branches ran its body again for
 *   each branch closing it.
 */

import { reversePostorder } from '../../../../foundation/structures/graphs/dominators.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { successorsOf } from '../../surface/flow/flow-graph.ts';
import type { BlockId, FlowBlock, FlowFunction, Operation } from '../../surface/flow/flow-ir.ts';

/** What a forward rule decides: what reaches where paths meet, and what an operation does. */
export interface ForwardRule<State> {
  /** What reaches a point where paths meet, from what each path brings. */
  readonly join: (states: readonly State[]) => State;
  /** Whether `later`, joined over `earlier`, holds nothing more: the point has settled. */
  readonly settled: (earlier: State, later: State) => boolean;
  /** The state after `operation`, run from `state`. */
  readonly operation: (operation: Operation, state: State) => State;
  /**
   * The state a block's operations start from, given what reaches it: a copy, for a rule whose
   * operations update their state in place rather than make a new one.
   */
  readonly enter?: (state: State) => State;
}

/**
 * What reaches the start of each block of `flow`, run from `entry`; undefined for a block no path
 * reaches.
 */
export function runForward<State>(
  flow: FlowFunction,
  rule: ForwardRule<State>,
  entry: State,
): readonly (State | undefined)[] {
  const reaching: (State | undefined)[] = flow.blocks.map(() => undefined);
  reaching[0] = entry;
  const order = reversePostorder<BlockId>({
    root: 0,
    next: (block) => successorsOf(blockAt(flow, block).exit),
  });
  const waiting = new Set<BlockId>([0]);
  while (waiting.size > 0) {
    for (const block of order) {
      if (waiting.delete(block)) {
        const ran = blockAt(flow, block);
        const state = ranThrough(ran, rule, reaching[block] as State);
        for (const next of successorsOf(ran.exit)) {
          if (reachesAnew(rule, reaching, next, state)) {
            waiting.add(next);
          }
        }
      }
    }
  }
  return reaching;
}

/** The state after `block`'s operations, run from what reaches it. */
function ranThrough<State>(
  { operations }: FlowBlock,
  rule: ForwardRule<State>,
  reached: State,
): State {
  const start = rule.enter === undefined ? reached : rule.enter(reached);
  return operations.reduce((before, operation) => rule.operation(operation, before), start);
}

/** Whether each block of `flow` is one some path reaches, by its position. */
export function reachedBlocks(flow: FlowFunction): readonly boolean[] {
  const reached = runForward<true>(
    flow,
    { join: () => true, settled: () => true, operation: (_, state) => state },
    true,
  );
  return reached.map((state) => state !== undefined);
}

function blockAt(flow: FlowFunction, block: BlockId): FlowBlock {
  return flow.blocks[block] ?? unreachable(`No block ${block}.`);
}

/** Joins `state` into what reaches `block`; whether that grew, so `block` runs again. */
function reachesAnew<State>(
  rule: ForwardRule<State>,
  reaching: (State | undefined)[],
  block: BlockId,
  state: State,
): boolean {
  const earlier = reaching[block];
  const later = earlier === undefined ? state : rule.join([earlier, state]);
  if (earlier !== undefined && rule.settled(earlier, later)) {
    return false;
  }
  reaching[block] = later;
  return true;
}
