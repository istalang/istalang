/**
 * Where a variable whose type may reach a disposable hands its value over at its last use
 * (proposal 25B, rule 3's table): such a variable lets go at its block's end, as its guards rely on
 * (§16), so its last use is a move only into a receiver let go of no earlier. One answer, over the
 * flow alone, which lowering places its moves by and the checker's demands read (K1's home, beside
 * liveness.ts):
 *
 * - **Its own next value** (`x = g(x)` through a `mut` parameter, `s = Wrap{inner: s}`): the
 *   operation's value, written into the variable by the next operation.
 * - **What the flow returns** (`return g(x)`): the operation's value, returned with nothing between
 *   but releases.
 * - **A variable** the operation copies the value into (`let b = a`), let go of no earlier than the
 *   source on every path on from there: the first release of either lets go of the source, or the
 *   path leaves the flow, whose end lets go of both.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { successorsOf } from './flow-graph.ts';
import type { FlowFunction, ValueId } from './flow-ir.ts';
import type { FlowPosition } from './uses.ts';

/**
 * Whether `variable`, dead past the operation at `at`, hands its value over there (the banner); any
 * other holder liveness.ts ends, a held read, hands nothing over.
 */
export function handsOverAt(flow: FlowFunction, variable: ValueId, at: FlowPosition): boolean {
  const { operations, exit } = flow.blocks[at.block] ?? unreachable(`No block ${at.block}.`);
  const operation = operations[at.index];
  if (
    flow.values[variable]?.kind !== 'variable' ||
    operation === undefined ||
    !('into' in operation)
  ) {
    return false;
  }
  const { into } = operation;
  const rest = operations.slice(at.index + 1);
  const [next] = rest;
  if (next?.op === 'copy' && next.from === into && next.into === variable) {
    return true;
  }
  if (rest.every((each) => each.op === 'release')) {
    return exit.kind === 'return' && exit.value === into;
  }
  return (
    operation.op === 'copy' &&
    flow.values[into]?.kind === 'variable' &&
    releasedNoEarlier(flow, { receiver: into, source: variable }, at)
  );
}

/**
 * Whether every path on from the operation at `at` lets go of `source` before, or as, it lets go of
 * `receiver`, or leaves the flow first.
 */
function releasedNoEarlier(
  flow: FlowFunction,
  { receiver, source }: { readonly receiver: ValueId; readonly source: ValueId },
  at: FlowPosition,
): boolean {
  const seen = new Set<number>();
  const pending: FlowPosition[] = [{ block: at.block, index: at.index + 1 }];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const { operations, exit } = flow.blocks[next.block] ?? unreachable(`No block ${next.block}.`);
    const released = operations
      .slice(next.index)
      .find(
        (each) =>
          each.op === 'release' && (each.values.includes(source) || each.values.includes(receiver)),
      );
    if (released?.op === 'release' && !released.values.includes(source)) {
      return false;
    }
    if (released === undefined) {
      for (const to of successorsOf(exit).filter((each) => !seen.has(each))) {
        seen.add(to);
        pending.push({ block: to, index: 0 });
      }
    }
  }
  return true;
}
