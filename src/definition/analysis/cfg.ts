/**
 * A code entry's control-flow graph: its blocks, each named by its first instruction, the edges
 * between them, their dominators and loops (foundation/structures/graphs/dominators.ts), which
 * printing an entry as structured code reads (codegen/control/structured/).
 *
 * - **A block starts** at the entry, at every label an instruction names, and after every
 *   instruction that names one or never goes on (`endsBlock`), so control enters a block only at
 *   its start and leaves it only at its end.
 * - **An edge per label,** kept as often as the end names it (a `switch` naming one target for
 *   several variants), since printing tells a target entered once from one entered twice.
 * - Going on past the last instruction leads to no block: validation refuses no such code, so the
 *   printer says where it goes (unreachable).
 */

import {
  type Dominators,
  dominatorsOf,
  type Loops,
  loopsOf,
  type RootedGraph,
} from '../../foundation/structures/graphs/dominators.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { endsBlock, operandsOf, successorsOf } from '../instructions/instruction.ts';
import type { CodeFunction } from '../tables/functions.ts';

export interface ControlFlow {
  /** The last instruction of the block starting at `block`. */
  readonly endOf: (block: number) => number;
  /** The blocks `block`'s end goes on to, once per label naming each, past the code left out. */
  readonly successors: (block: number) => readonly number[];
  readonly dominators: Dominators<number>;
  readonly loops: Loops<number>;
}

const flows = new WeakMap<CodeFunction, ControlFlow>();

/** The control-flow graph of `code`. */
export function controlFlowOf(code: CodeFunction): ControlFlow {
  return memo(flows, code, () => {
    const { instructions } = code;
    const starts = new Set([0]);
    instructions.forEach((subject, at) => {
      const { labels } = operandsOf(subject);
      for (const label of labels) {
        starts.add(label);
      }
      if (labels.length > 0 || endsBlock(subject)) {
        starts.add(at + 1);
      }
    });
    const ordered = [...starts]
      .filter((start) => start < instructions.length)
      .sort((a, b) => a - b);
    const ends = new Map(
      ordered.map((start, at) => [start, (ordered[at + 1] ?? instructions.length) - 1]),
    );
    const endOf = (block: number) => ends.get(block) ?? block;
    const successors = (block: number) => {
      const end = endOf(block);
      const last = instructions[end];
      return last === undefined
        ? []
        : successorsOf(last, end).filter((target) => target < instructions.length);
    };
    const graph: RootedGraph<number> = { root: 0, next: successors };
    const dominators = dominatorsOf(graph);
    return { endOf, successors, dominators, loops: loopsOf(graph, dominators) };
  });
}
