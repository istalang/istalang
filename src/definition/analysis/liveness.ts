/**
 * Which registers each instruction of a code entry finds live (`liveBefore`): read there, or on some
 * path after before anything writes them again. A backward analysis to a fixpoint, the mirror of
 * the forward one beside it (forward.ts), over what its caller counts as a read and a write.
 *
 * - **Instructions are visited in passes, last first** (structures/graphs/settling.ts), every one
 *   once, then only the predecessors of one whose live set grew; sets only grow, so it ends.
 * - **No path reaching an instruction** is the caller's to say: an instruction nothing reaches still
 *   reads what its caller says it reads.
 */

import { TypedFastBitSet } from 'typedfastbitset';
import { joinBits } from '../../foundation/structures/collections/bits.ts';
import { visitUntilSettled } from '../../foundation/structures/graphs/settling.ts';
import { successorsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';

/** What an instruction of a code entry reads and writes, by its position. */
export interface RegisterUses {
  readonly reads: (at: number) => Iterable<Register>;
  readonly writes: (at: number) => Iterable<Register>;
}

const nothing = new TypedFastBitSet();

/** The registers each instruction of `code` finds live, by position (the banner). */
export function liveBefore(
  code: CodeFunction,
  { reads, writes }: RegisterUses,
): readonly TypedFastBitSet[] {
  const successors = code.instructions.map(successorsOf);
  const predecessors: number[][] = code.instructions.map(() => []);
  successors.forEach((each, at) => {
    for (const next of each) {
      predecessors[next]?.push(at);
    }
  });
  const written = code.instructions.map((_, at) => [...writes(at)]);
  const live = code.instructions.map((_, at) => new TypedFastBitSet(reads(at)));
  /** Adds to what `at` finds live what its successors do that it doesn't write; whether that grew. */
  const grew = (at: number): boolean => {
    const found = live[at];
    if (found === undefined) {
      return false;
    }
    const after = new TypedFastBitSet();
    for (const next of successors[at] ?? []) {
      joinBits(after, live[next] ?? nothing);
    }
    for (const register of written[at] ?? []) {
      if (after.has(register)) {
        after.remove(register);
      }
    }
    if (after.difference_size(found) === 0) {
      return false;
    }
    joinBits(found, after);
    return true;
  };
  const lastFirst = [...code.instructions.keys()].reverse();
  visitUntilSettled(lastFirst, lastFirst, (at, wait) => {
    if (grew(at)) {
      for (const before of predecessors[at] ?? []) {
        wait(before);
      }
    }
  });
  return live;
}
