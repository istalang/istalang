/**
 * What a panic unwinding through an entry's catch lets go of (`unwound`, entry.ts), and where a
 * register its value moved out of must be emptied (`readAfter`): a catch listing every register it
 * may let go of costs a `try` in most entries and an emptying after every move, which a release
 * build pays for in bytes.
 *
 * - **The catch lists a register** that may own its value where an instruction may panic
 *   (../definition/instructions/effects.ts `mayPanic`), and each lend's: an unwinding
 *   termination ends lends unchecked (../definition/validation/lends.ts). A register owning nothing
 *   at every such instruction leaves the catch, and an entry listing none needs no catch at all.
 * - **A moved-out register is emptied** only where some path after reads what it held as owning
 *   before something writes it again: the catch at an instruction that may panic, a let-go the
 *   codegen writes (one `emptyBefore` doesn't skip), or a `park`, which saves every register in
 *   its frame's record. The register a let-go or a lend's end empties is read the same way. Other
 *   reads of a moved-out register the verifier refuses (../definition/validation/ownership.ts).
 * - **Only owning registers hold what a let-go acts on** (../definition/analysis/forward.ts
 *   `owningIn`): a plain value, a borrow and a transient's cell have no holder of the entry's to drop.
 */

import { emptyBefore, mayOwning } from '../definition/analysis/empty-registers.ts';
import { owningIn } from '../definition/analysis/forward.ts';
import { liveBefore } from '../definition/analysis/liveness.ts';
import { effectOf, mayPanic } from '../definition/instructions/effects.ts';
import { successorsOf } from '../definition/instructions/instruction.ts';
import type { Register } from '../definition/operands.ts';
import { type CodeFunction, lendRegistersOf } from '../definition/tables/functions.ts';
import type { RunType } from '../definition/tables/types.ts';

/** What a catch over `code` reads of its registers. */
export interface Unwinding {
  /** The registers a panic unwinding may find holding what it lets go of, in order. */
  readonly unwound: readonly Register[];
  /**
   * What instruction `at` itself reads of what registers hold: the catch's registers where it may
   * panic, those a let-go codegen writes acts on, and every register where a `park` saves them.
   */
  readonly readsAt: (at: number) => readonly Register[];
  /** Whether a path after instruction `at` reads what `register` held, before writing it again. */
  readonly readAfter: (at: number, register: Register) => boolean;
}

/** What unwinding through `code` reads; `types` its types. */
export function unwindingOf(code: CodeFunction, types: readonly RunType[]): Unwinding {
  const lends = lendRegistersOf(code);
  const owning = owningIn(code, types);
  const unwound = unwoundRegisters(code, owning, lends);
  const reads = readsAt(code, { owning, lends, unwound });
  const live = liveBefore(code, {
    reads: (at) => reads[at] ?? [],
    writes: (at) => {
      const subject = code.instructions[at];
      if (subject === undefined) {
        return [];
      }
      const { owned, borrowed } = effectOf(code, subject);
      return [...owned, ...borrowed];
    },
  });
  return {
    unwound,
    readsAt: (at) => reads[at] ?? [],
    readAfter: (at, register) => {
      const subject = code.instructions[at];
      return (
        subject !== undefined &&
        successorsOf(subject, at).some((next) => live[next]?.has(register) === true)
      );
    },
  };
}

/** The registers the catch lists: each lend's, and each that may own where an instruction may panic. */
function unwoundRegisters(
  code: CodeFunction,
  owning: (register: Register) => boolean,
  lends: ReadonlySet<Register>,
): readonly Register[] {
  const states = mayOwning(code);
  const panicking = code.instructions.flatMap((subject, at) =>
    states[at] !== undefined && mayPanic(code, subject) ? [states[at]] : [],
  );
  return code.registers.flatMap((_, register) =>
    lends.has(register) || (owning(register) && panicking.some((state) => state[register] === true))
      ? [register]
      : [],
  );
}

/** What each instruction of `code` itself reads of what its registers hold, by position. */
function readsAt(
  code: CodeFunction,
  {
    owning,
    lends,
    unwound,
  }: {
    readonly owning: (register: Register) => boolean;
    readonly lends: ReadonlySet<Register>;
    readonly unwound: readonly Register[];
  },
): readonly (readonly Register[])[] {
  const states = mayOwning(code);
  const empty = emptyBefore(code);
  const saved = code.registers.flatMap((_, register) =>
    owning(register) || lends.has(register) ? [register] : [],
  );
  return code.instructions.map((subject, at) => {
    if (states[at] === undefined) {
      return [];
    }
    if (subject.kind === 'park') {
      return saved;
    }
    const effect = effectOf(code, subject);
    const letGo = effect.letGo.filter((register) => !empty(at, register));
    return mayPanic(code, subject) ? [...new Set([...unwound, ...letGo])] : letGo;
  });
}
