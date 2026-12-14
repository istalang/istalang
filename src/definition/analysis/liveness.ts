/**
 * Which registers each instruction of a code entry finds live (`liveBefore`): read there, or on some
 * path after before anything writes them again. A backward analysis to a fixpoint, the mirror of
 * the forward one beside it (forward.ts), over what its caller counts as a read and a write.
 *
 * - **A worklist** visits every instruction once, last first, then only the predecessors of one
 *   whose live set grew, each having seen what it holds before; sets only grow, so it ends.
 * - **No path reaching an instruction** is the caller's to say: an instruction nothing reaches still
 *   reads what its caller says it reads.
 */

import { successorsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';

/** What an instruction of a code entry reads and writes, by its position. */
export interface RegisterUses {
  readonly reads: (at: number) => Iterable<Register>;
  readonly writes: (at: number) => Iterable<Register>;
}

/** The registers each instruction of `code` finds live, by position (the banner). */
export function liveBefore(
  code: CodeFunction,
  { reads, writes }: RegisterUses,
): readonly ReadonlySet<Register>[] {
  const predecessors: number[][] = code.instructions.map(() => []);
  code.instructions.forEach((subject, at) => {
    for (const next of successorsOf(subject, at)) {
      predecessors[next]?.push(at);
    }
  });
  const written = code.instructions.map((_, at) => new Set(writes(at)));
  const live: Set<Register>[] = code.instructions.map((_, at) => new Set(reads(at)));
  /** Adds to what `at` finds live what its successors do that it doesn't write; whether that grew. */
  const grew = (at: number): boolean => {
    const subject = code.instructions[at];
    const found = live[at];
    if (subject === undefined || found === undefined) {
      return false;
    }
    const before = found.size;
    for (const next of successorsOf(subject, at)) {
      for (const register of live[next] ?? []) {
        if (written[at]?.has(register) !== true) {
          found.add(register);
        }
      }
    }
    return found.size !== before;
  };
  const pending = code.instructions.map((_, at) => at);
  for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
    if (grew(at)) {
      pending.push(...(predecessors[at] ?? []));
    }
  }
  return live;
}
