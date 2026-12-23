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
 * - **A flow with no loop settles on its one pass,** each block run once after all that lead to it, so
 *   a rule finding things on its settled states finds them on that pass; one that loops runs once
 *   more over them (`runRecorded`). Whether it loops is read off that order, never off the blocks'
 *   numbers: the builder numbers where branches meet before the branches.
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
  return runToSettled(flow, rule, {
    order: runOrder(flow),
    entry,
    run: (block, reached) => ranThrough(block, rule, reached),
  });
}

/** How a rule records what it finds on a flow's settled states (`runRecorded`). */
interface Recording<State> {
  readonly entry: State;
  /** Called once, before the first block is recorded. */
  readonly begin: () => void;
  /** Runs `block`'s operations from what reaches it, recording; the state after them. */
  readonly record: (block: FlowBlock, reached: State) => State;
}

/**
 * Runs `rule` over `flow` and records each block a path reaches once, from its settled state: on
 * the only run of a flow with no loop, else on one more once it has settled.
 */
export function runRecorded<State>(
  flow: FlowFunction,
  rule: ForwardRule<State>,
  { entry, begin, record }: Recording<State>,
): void {
  const order = runOrder(flow);
  if (!loops(flow, order)) {
    begin();
    runToSettled(flow, rule, { order, entry, run: record });
    return;
  }
  const reaching = runToSettled(flow, rule, {
    order,
    entry,
    run: (block, reached) => ranThrough(block, rule, reached),
  });
  begin();
  for (const block of order) {
    record(blockAt(flow, block), reaching[block] as State);
  }
}

/** The blocks some path of `flow` reaches, each before every one it leads to but around a loop. */
function runOrder(flow: FlowFunction): readonly BlockId[] {
  return reversePostorder<BlockId>({
    root: 0,
    next: (block) => successorsOf(blockAt(flow, block).exit),
  });
}

/** Whether a path of `flow`, whose `runOrder` is `order`, leads back to a block it left. */
function loops(flow: FlowFunction, order: readonly BlockId[]): boolean {
  const position = new Map(order.map((block, at) => [block, at]));
  return order.some((block, at) =>
    successorsOf(blockAt(flow, block).exit).some((next) => (position.get(next) ?? 0) <= at),
  );
}

/** What reaches each block of `flow` once it settles, `run` giving the state after a block. */
function runToSettled<State>(
  flow: FlowFunction,
  rule: Pick<ForwardRule<State>, 'join' | 'settled'>,
  {
    order,
    entry,
    run,
  }: {
    readonly order: readonly BlockId[];
    readonly entry: State;
    readonly run: (block: FlowBlock, reached: State) => State;
  },
): readonly (State | undefined)[] {
  const reaching: (State | undefined)[] = flow.blocks.map(() => undefined);
  reaching[0] = entry;
  const waiting = new Set<BlockId>([0]);
  while (waiting.size > 0) {
    for (const block of order) {
      if (waiting.delete(block)) {
        const ran = blockAt(flow, block);
        const state = run(ran, reaching[block] as State);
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
  rule: Pick<ForwardRule<State>, 'join' | 'settled'>,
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
